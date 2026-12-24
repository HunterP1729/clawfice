/**
 * Hermes, Codex and OpenClaw: their events, through the hook's translators and whitelist, the
 * adapters and the engine. Codex and OpenClaw payloads follow their published docs and types;
 * they were not recorded from a real run.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTranslator, filesInPatch, sanitizePayload } from '../integrations/claude-code/hook.mjs';
import openclawPlugin, { createBridge, observe } from '../integrations/openclaw/index.js';
import { getAdapter, resetAdapters } from '../server/adapters/index.ts';
import { startServer } from '../server/app.ts';
import { OfficeEngine } from '../shared/engine.ts';
import { handoffVerdict } from '../shared/handoff.ts';
import type { OfficeSnapshot, Receipt } from '../shared/protocol.ts';
import { rawRequest } from './helpers/http.ts';
import { isolateHome, makeTempDir } from './helpers/tmp.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOOK = path.join(ROOT, 'integrations/claude-code/hook.mjs');
const SECRET = 'a'.repeat(64);
/** In every place that must stay on the user's side. */
const CANARY = 'CANARY7f3a';
const T0 = 1_700_000_000_000;

type Raw = Record<string, unknown>;

/** Runs events of one provider all the way into an engine, and keeps everything that would be sent. */
function office(provider: 'hermes' | 'codex' | 'openclaw') {
  resetAdapters();
  let now = T0;
  const engine = new OfficeEngine({}, () => now);
  const translate = createTranslator(provider)!;
  const sent: string[] = [];
  const send = (raw: Raw) => {
    now += 10;
    for (const event of translate(raw)) {
      const payload = sanitizePayload(event, { fileKeySecret: SECRET, callKeySecret: SECRET });
      if (!payload) continue;
      const body = { v: 1, source: 'hook', ts: now, payload };
      sent.push(JSON.stringify(body));
      for (const ev of getAdapter(provider)!.normalize(body, now)) engine.ingest(ev);
    }
  };
  const agents = () => engine.snapshot().agents;
  return { engine, send, sent, agents, lead: () => agents().find((a) => a.kind === 'main'), kid: () => agents().find((a) => a.kind === 'subagent') };
}

const PATCH = `*** Begin Patch\n*** Update File: src/${CANARY}/app.ts\n@@\n-a\n+${CANARY}\n*** Add File: src/new.ts\n+x\n*** End Patch`;

describe('patches', () => {
  it('finds every file, and nothing in the changed lines', () => {
    expect(filesInPatch('*** Begin Patch\n*** Update File: a b.ts\n*** Move to: c.ts\n+*** Add File: no.ts\n*** Delete File: d.ts\r\n*** End Patch')).toEqual(['a b.ts', 'c.ts', 'd.ts']);
    expect(filesInPatch(undefined)).toEqual([]);
  });
});

describe('Codex', () => {
  const base = { session_id: 'thr_1', cwd: '/work/shop', model: 'gpt-x', turn_id: 't1', transcript_path: `/home/${CANARY}` };
  const ev = (hook_event_name: string, extra: Raw = {}): Raw => ({ ...base, hook_event_name, ...extra });
  const bash = (command: string, tool_response: unknown) => ev('PostToolUse', { tool_name: 'Bash', tool_use_id: 'c1', tool_input: { command }, tool_response });

  it('turns an edit and a passing test into proven work, and sends nothing private', () => {
    const { send, lead, sent, engine } = office('codex');
    send(ev('SessionStart', { source: 'startup' }));
    send(ev('UserPromptSubmit', { prompt: CANARY }));
    send(ev('PreToolUse', { tool_name: 'apply_patch', tool_use_id: 'c0', tool_input: { command: PATCH } }));
    expect(lead()).toMatchObject({ provider: 'codex', role: 'Codex', state: 'working', currentTool: 'Edit' });
    send(ev('PostToolUse', { tool_name: 'apply_patch', tool_use_id: 'c0', tool_input: { command: PATCH }, tool_response: 'Success. Updated the following files' }));
    send(bash(`npm test -- ${CANARY}`, { exit_code: 0, output: CANARY }));
    send(ev('Stop', { last_assistant_message: `${CANARY} All tests pass.` }));
    expect(lead()?.receipt).toMatchObject({ status: 'verified', files: 2, claimed: true });
    expect(engine.snapshot().reviews).toHaveLength(1);
    expect(sent.join()).not.toContain(CANARY);
  });

  it('never calls a test passed when the outcome is not known', () => {
    const results: [unknown, string][] = [
      [{ exit_code: 0 }, 'passed'],
      [{ exit_code: 1, output: 'x' }, 'failed'],
      ['Process exited with code 1\nOutput:\nboom', 'failed'],
      ['Exit code: 0\nWall time: 1s', 'passed'],
      ['12 passed, 0 failed', 'passed'],
      ['something else', 'unclear'],
      [null, 'unclear'],
    ];
    for (const [response, want] of results) {
      const { send, sent } = office('codex');
      send(bash('npm test', response));
      expect(JSON.parse(sent[0]).payload.tool_detail.check, JSON.stringify(response)).toEqual({ kind: 'test', result: want });
    }
  });

  it('shows subagents, prompts for permission, and interrupts', () => {
    const { send, lead, kid } = office('codex');
    send(ev('UserPromptSubmit'));
    send(ev('PreToolUse', { tool_name: 'spawn_agent', tool_input: { message: CANARY, agent_type: 'worker' } }));
    send(ev('SubagentStart', { agent_id: 'a1', agent_type: 'worker' }));
    expect(kid()).toMatchObject({ role: 'worker', parentKey: 'codex:thr_1' });
    send(ev('SubagentStop', { agent_id: 'a1', agent_type: 'worker', last_assistant_message: 'All tests pass.' }));
    expect(handoffVerdict(lead()?.handoffs?.[0].receipt as Receipt)).toBe('contradicted');
    send(ev('PermissionRequest', { tool_name: 'Bash', tool_input: { command: CANARY } }));
    expect(lead()?.state).toBe('waiting');
    send(ev('Interrupt'));
    expect(lead()?.state).toBe('available');
    expect(lead()?.errorCount).toBe(0);
  });

  it('reports a patch that did not apply as a failure, not as a change', () => {
    const { send, lead } = office('codex');
    send(ev('PostToolUse', { tool_name: 'apply_patch', tool_input: { command: PATCH }, tool_response: `apply_patch verification failed: ${CANARY}` }));
    expect(lead()?.errorCount).toBe(1);
    send(ev('Stop'));
    expect(lead()?.receipt?.status).toBe('no-changes');
  });
});

describe('Hermes', () => {
  const s = { session_id: '20261224_101010_abcdef', cwd: '/work/shop' };
  const tool = (event: string, tool_name: string, args: Raw, extra: Raw = {}): Raw => ({ event, ...s, tool_name, tool_call_id: 'call_1', args, ...extra });
  const shell = (result: Raw, args: Raw = {}) => tool('post_tool_call', 'terminal', { command: 'pytest', ...args }, { result, status: (result.exit_code ?? 0) === 0 ? 'ok' : 'error' });

  it('follows a turn from the message to the proof', () => {
    const { send, lead, sent } = office('hermes');
    send({ event: 'on_session_start', ...s, model: 'm' });
    send({ event: 'pre_llm_call', ...s });
    send(tool('pre_tool_call', 'patch', { path: 'app.py' }));
    expect(lead()).toMatchObject({ provider: 'hermes', role: 'Hermes', state: 'working', currentTool: 'Edit' });
    send(tool('post_tool_call', 'patch', { path: 'app.py' }, { status: 'ok', result: { files_modified: [`/work/${CANARY}/app.py`] } }));
    send(shell({ exit_code: 0, output: CANARY }));
    send({ event: 'post_llm_call', ...s, assistant_response: `${CANARY}. Tests pass.` });
    expect(lead()?.state).toBe('working');
    send({ event: 'on_session_end', ...s, completed: true, failed: false, interrupted: false });
    expect(lead()).toMatchObject({ state: 'done', receipt: { status: 'verified', files: 1, claimed: true } });
    // Closing Hermes reports an interrupted turn although none was running.
    send({ event: 'on_session_end', ...s, interrupted: true });
    expect(lead()?.state).toBe('done');
    send({ event: 'on_session_finalize', ...s });
    expect(lead()?.state).toBe('disconnected');
    expect(sent.join()).not.toContain(CANARY);
  });

  it('knows interrupted and failed turns', () => {
    const { send, lead } = office('hermes');
    send({ event: 'pre_llm_call', ...s });
    send({ event: 'on_session_end', ...s, interrupted: true });
    expect(lead()?.state).toBe('available');
    send({ event: 'pre_llm_call', ...s });
    send({ event: 'on_session_end', ...s, failed: true });
    expect(lead()?.state).toBe('error');
  });

  it('reads test results by exit code', () => {
    const results: [Raw, Raw, string][] = [
      [{ exit_code: 0 }, {}, 'passed'],
      [{ exit_code: 1, output: '1 failed' }, {}, 'failed'],
      [{ exit_code: null, status: 'yielded_to_background' }, {}, 'unclear'],
      [{ exit_code: 0 }, { background: true }, 'unclear'],
      [{ exit_code: 124, error: 'timed out' }, {}, 'unclear'],
      [{ exit_code: 1, status: 'blocked' }, {}, 'unclear'],
      [{}, {}, 'unclear'],
    ];
    for (const [result, args, want] of results) {
      const { send, sent } = office('hermes');
      send(shell(result, args));
      expect(JSON.parse(sent[0]).payload.tool_detail.check.result, JSON.stringify(result)).toBe(want);
    }
  });

  it('turns the session of a delegated agent into a subagent of the lead', () => {
    const { send, lead, kid, agents } = office('hermes');
    const child = { session_id: 'child_1', cwd: '/work/shop' };
    send({ event: 'pre_llm_call', ...s });
    send({ event: 'subagent_start', parent_session_id: s.session_id, child_session_id: 'child_1', child_subagent_id: 'sa-0-1234abcd', child_role: 'leaf' });
    send({ event: 'on_session_start', ...child });
    send({ event: 'pre_llm_call', ...child });
    send({ ...tool('post_tool_call', 'write_file', { path: 'a.py' }, { status: 'ok', result: {} }), ...child });
    send({ event: 'on_session_end', ...child, completed: true });
    expect(agents()).toHaveLength(2);
    expect(kid()).toMatchObject({ agentId: 'sa-0-1234abcd', role: 'leaf', state: 'working' });
    // One of its own helpers still belongs to the same lead.
    send({ event: 'subagent_start', parent_session_id: 'child_1', child_session_id: 'child_2', child_subagent_id: 'sa-1-x' });
    expect(agents().filter((a) => a.parentKey === lead()?.key)).toHaveLength(2);
    send({ event: 'subagent_stop', parent_session_id: s.session_id, child_session_id: 'child_1', child_status: 'completed', child_summary: 'All tests pass.' });
    expect(handoffVerdict(lead()?.handoffs?.[0].receipt as Receipt)).toBe('contradicted');
  });

  it('keeps one agent when a compaction gives the conversation a new id', () => {
    const { send, agents } = office('hermes');
    send({ event: 'pre_llm_call', ...s });
    send({ event: 'post_compaction', session_id: 'next_1', old_session_id: s.session_id });
    send({ ...tool('pre_tool_call', 'terminal', { command: 'ls' }), session_id: 'next_1' });
    send({ event: 'on_session_end', session_id: 'next_1', completed: true });
    expect(agents()).toHaveLength(1);
    expect(agents()[0].state).toBe('done');
  });

  it('waits for approvals and questions', () => {
    for (const kind of ['approval', 'sudo', 'clarify']) {
      const { send, lead } = office('hermes');
      send({ event: 'pre_llm_call', ...s });
      send({ event: 'on_human_input_request', ...s, kind });
      expect(lead()?.state, kind).toBe('waiting');
      send(tool('post_tool_call', 'terminal', { command: 'ls' }, { status: 'ok', result: { exit_code: 0 } }));
      expect(lead()?.state, kind).toBe('working');
    }
  });
});

/** An OpenClaw api that only remembers handlers. */
function fakeOpenClaw() {
  const handlers: Record<string, (event: unknown, ctx: unknown) => unknown> = {};
  return { api: { on: (name: string, fn: (event: unknown, ctx: unknown) => unknown) => void (handlers[name] = fn) }, handlers };
}

describe('OpenClaw', () => {
  const KEY = `agent:main:whatsapp:+${CANARY}`;
  const ctx = { sessionKey: KEY, sessionId: 'uuid', workspaceDir: '/work/shop' };

  function openclaw() {
    const o = office('openclaw');
    const { api, handlers } = fakeOpenClaw();
    observe(api, { send: (raw: Raw) => o.send(JSON.parse(JSON.stringify(raw))) });
    const fire = (name: string, event: Raw = {}, c: Raw = ctx) => expect(handlers[name](event, c)).toBeUndefined();
    const exec = (details: Raw, params: Raw = {}) =>
      fire('after_tool_call', { toolName: 'exec', toolCallId: 'x', params: { command: 'npm test', ...params }, result: { content: [{ type: 'text', text: CANARY }], details } });
    return { ...o, fire, exec };
  }

  it('follows a run, and sends neither the chat nor who it is with', () => {
    const { fire, exec, lead, sent, agents } = openclaw();
    fire('session_start', { sessionId: 'uuid', sessionKey: KEY });
    fire('model_call_started', { runId: 'r1', callId: '1', model: 'm' });
    fire('before_tool_call', { toolName: 'apply_patch', toolCallId: 'x', params: { input: PATCH } });
    expect(lead()).toMatchObject({ provider: 'openclaw', role: 'OpenClaw', state: 'working', currentTool: 'Edit', projectName: 'shop' });
    fire('after_tool_call', { toolName: 'apply_patch', toolCallId: 'x', params: { input: PATCH }, result: {} });
    exec({ status: 'completed', exitCode: 0 });
    fire('model_call_started', { runId: 'r1', callId: '2', model: 'm' });
    fire('agent_end', { runId: 'r1', success: true, messages: [{ role: 'user', content: CANARY }, { role: 'assistant', content: [{ type: 'text', text: 'All tests pass.' }] }] });
    expect(lead()).toMatchObject({ state: 'done', receipt: { status: 'verified', files: 2, claimed: true } });
    expect(agents()).toHaveLength(1);
    expect(sent.join()).not.toContain(CANARY);
    expect(sent.join()).not.toContain('whatsapp');
  });

  it('reads test results, stops and failures', () => {
    const { fire, exec, sent, lead } = openclaw();
    const last = () => JSON.parse(sent.at(-1) as string).payload.tool_detail.check.result;
    exec({ status: 'failed', exitCode: 1 });
    expect(last()).toBe('failed');
    exec({ status: 'running' });
    expect(last()).toBe('unclear');
    exec({});
    expect(last()).toBe('unclear');
    fire('model_call_started', { runId: 'r2' });
    fire('run_stopped', { source: 'client', sessions: [{ agentId: 'main', sessionKey: KEY }], runIds: ['r2'] }, {});
    fire('agent_end', { runId: 'r2', success: false, messages: [] });
    expect(lead()?.state).toBe('available');
    fire('model_call_started', { runId: 'r3' });
    fire('agent_end', { runId: 'r3', success: false, messages: [] });
    expect(lead()?.state).toBe('error');
  });

  it('shows a spawned session as a subagent, once', () => {
    const { fire, agents, lead } = openclaw();
    const child = { sessionKey: 'agent:main:subagent:1' };
    fire('model_call_started', { runId: 'r1' });
    fire('subagent_spawned', { childSessionKey: child.sessionKey, agentId: 'coder', runId: 'r2', label: CANARY }, { requesterSessionKey: KEY });
    fire('session_start', {}, child);
    fire('model_call_started', { runId: 'r2' }, child);
    fire('after_tool_call', { toolName: 'write', params: { path: 'a.ts' }, result: {} }, child);
    expect(agents()).toHaveLength(2);
    fire('agent_end', { success: true, messages: [{ role: 'assistant', content: 'All tests pass.' }] }, child);
    fire('subagent_ended', { targetSessionKey: child.sessionKey, reason: 'done' }, {});
    expect(agents()).toHaveLength(2);
    expect(lead()?.handoffs).toHaveLength(1);
    expect(handoffVerdict(lead()?.handoffs?.[0].receipt as Receipt)).toBe('contradicted');
  });

  it('survives events it does not understand', () => {
    const { api, handlers } = fakeOpenClaw();
    observe(api, { send: () => { throw new Error('x'); } });
    for (const fn of Object.values(handlers)) for (const v of [undefined, null, {}, 'x']) expect(fn(v, undefined)).toBeUndefined();
    // Not installed by the installer: no clawfice.json, so it does nothing.
    const quiet = fakeOpenClaw();
    openclawPlugin.register(quiet.api);
    expect(quiet.handlers).toEqual({});
  });
});

/* ------------------------- through real processes ------------------------- */

describe('hook --stream', () => {
  let env: ReturnType<typeof isolateHome>;
  let server: Awaited<ReturnType<typeof startServer>>;
  beforeEach(async () => {
    resetAdapters();
    env = isolateHome();
    server = await startServer({ port: 0, token: SECRET });
    fs.writeFileSync(path.join(env.home, 'config.json'), JSON.stringify({ version: 1, host: '127.0.0.1', port: server.port, token: SECRET }));
  });
  afterEach(async () => {
    await server.close();
    env.restore();
  });

  const state = async () => (await rawRequest(server.port, { path: '/api/state' })).json<OfficeSnapshot>();
  async function until(done: (s: OfficeSnapshot) => boolean): Promise<OfficeSnapshot> {
    for (let i = 0; ; i++) {
      const s = await state();
      if (done(s)) return s;
      if (i > 100) throw new Error(`gave up waiting: ${JSON.stringify(s)}`);
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  it('sends the lines in order, skips broken ones and ends with its input', async () => {
    const line = (raw: Raw) => JSON.stringify({ ts: Date.now(), raw: { session_id: 's1', ...raw } });
    const input = [line({ event: 'pre_llm_call' }), 'not json', '', '[]', line({ event: 'nope' }), line({ event: 'on_session_end', completed: true })].join('\n');
    const { spawn } = await import('node:child_process');
    const child = spawn(process.execPath, [HOOK, '--provider=hermes', '--stream'], { windowsHide: true });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.stdin.end(input);
    expect(await new Promise((r) => child.on('close', r))).toBe(0);
    expect(out).toBe('');
    const s = await state();
    expect(s.agents.map((a) => a.state)).toEqual(['done']);
  });

  it('carries events of the OpenClaw plugin', async () => {
    const { api, handlers } = fakeOpenClaw();
    const bridge = createBridge([process.execPath, HOOK]);
    observe(api, bridge);
    handlers.model_call_started({ runId: 'r' }, { sessionKey: 'agent:main:main' });
    handlers.agent_end({ success: true, messages: [] }, { sessionKey: 'agent:main:main' });
    const s = await until((x) => x.agents[0]?.state === 'done');
    expect(s.agents[0].provider).toBe('openclaw');
    bridge.close();
  });

  const python = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 9))'], { windowsHide: true }).status === 0);
  it.skipIf(!python)('carries events of the real Hermes plugin, and none of the private parts', async () => {
    const { dir, cleanup } = makeTempDir('clawfice-hermes-');
    fs.copyFileSync(path.join(ROOT, 'integrations/hermes/__init__.py'), path.join(dir, 'plugin.py'));
    fs.writeFileSync(path.join(dir, 'clawfice.json'), JSON.stringify({ node: process.execPath, hook: HOOK }));
    fs.writeFileSync(
      path.join(dir, 'drive.py'),
      `
import json, plugin
hooks = {}
class Ctx:
    def register_hook(self, name, fn): hooks[name] = fn
plugin.register(Ctx())
C = "${CANARY}"
s = dict(session_id="s1", task_id="t", turn_id="u", platform="cli", model="m")
def fire(name, **kw):
    assert hooks[name](**kw) is None
fire("on_session_start", **s)
fire("pre_llm_call", **s, user_message=C, conversation_history=[C])
call = dict(**s, tool_name="write_file", args={"path": C + "/app.py", "content": C}, tool_call_id="c1")
fire("pre_tool_call", **call)
fire("post_tool_call", **call, result=json.dumps({"ok": True, "note": C}), status="ok", error_message=None)
call = dict(**s, tool_name="terminal", args={"command": "pytest " + C}, tool_call_id="c2")
fire("pre_tool_call", **call)
fire("post_tool_call", **call, result=json.dumps({"output": C, "exit_code": 0, "error": None}), status="ok", error_message=None)
fire("subagent_start", parent_session_id="s1", child_session_id="k1", child_subagent_id="sa-0-1", child_role="leaf", child_goal=C)
fire("subagent_stop", parent_session_id="s1", child_session_id="k1", child_status="completed", child_summary=C)
fire("post_llm_call", **s, assistant_response=C + " Tests pass.", conversation_history=[C])
fire("on_session_end", **s, completed=True, failed=False, interrupted=False)
fire("pre_tool_call", tool_name=object(), args=3)
`,
    );
    const { spawn } = await import('node:child_process');
    const child = spawn(python!, ['drive.py'], { cwd: dir, windowsHide: true });
    let out = '';
    child.stderr.on('data', (d) => (out += d));
    expect(await new Promise((r) => child.on('close', r)), out).toBe(0);
    const s = await until((x) => (x.reviews ?? []).length > 0);
    expect(s.agents.find((a) => a.kind === 'main')).toMatchObject({ provider: 'hermes', receipt: { status: 'verified', claimed: true } });
    expect(s.agents.find((a) => a.kind === 'subagent')).toMatchObject({ role: 'leaf', state: 'done' });
    expect(JSON.stringify(s)).not.toContain(CANARY);
    cleanup();
  }, 30_000);
});

describe('agents installer', () => {
  let env: ReturnType<typeof isolateHome>;
  let codex: ReturnType<typeof makeTempDir>;
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [path.join(ROOT, 'scripts/agents.mjs'), ...args], {
      env: { ...process.env, CODEX_HOME: codex.dir, HERMES_HOME: path.join(codex.dir, 'no-hermes'), PATH: path.dirname(process.execPath) },
      encoding: 'utf8',
      windowsHide: true,
    });
  beforeEach(() => {
    env = isolateHome();
    codex = makeTempDir('clawfice-codex-');
  });
  afterEach(() => {
    env.restore();
    codex.cleanup();
  });

  it('adds Codex hooks next to your own, once, and takes only them away', () => {
    const file = path.join(codex.dir, 'hooks.json');
    const mine = { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] } };
    fs.writeFileSync(file, JSON.stringify(mine));
    expect(run('install', 'codex').status).toBe(1); // not interactive, no --yes
    expect(run('install', 'codex', '--dry-run').status).toBe(0);
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(mine);
    expect(run('install', 'codex', '--yes').status).toBe(0);
    expect(run('install', 'codex', '--yes').status).toBe(0);
    const { hooks } = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(hooks.Stop).toHaveLength(2);
    // Codex exits right after these and would kill a background hook.
    for (const ev of ['Stop', 'SubagentStop', 'SessionEnd']) expect(hooks[ev].at(-1).hooks[0].async, ev).toBe(false);
    expect(hooks.PreToolUse[0].hooks[0].async).toBe(true);
    expect(hooks.Stop[1].hooks[0]).toMatchObject({ timeout: 10, command: expect.stringMatching(/codex-hook\.mjs" --provider=codex --agent-office-3d$/) });
    expect(hooks.Interrupt[0].hooks[0].timeout).toBe(3);
    expect(fs.existsSync(path.join(env.home, 'bin/codex-hook.mjs'))).toBe(true);
    expect(fs.readdirSync(path.join(env.home, 'backups')).length).toBeGreaterThan(0);
    // Removing the Claude Code hooks leaves Codex alone.
    spawnSync(process.execPath, [path.join(ROOT, 'scripts/hooks.mjs'), 'uninstall', '--yes'], { env: process.env });
    expect(run('status').stdout).toContain('Codex: connected');
    expect(run('uninstall', '--yes').status).toBe(0);
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(mine);
    expect(fs.existsSync(path.join(env.home, 'bin/codex-hook.mjs'))).toBe(false);
  });

  it('changes nothing for agents that are not here', () => {
    for (const id of ['hermes', 'openclaw']) {
      const r = run('install', id, '--yes');
      expect(r.status).toBe(1);
      expect(`${r.stdout}${r.stderr}`).toContain('was not found');
    }
    expect(fs.existsSync(path.join(env.home, 'openclaw-plugin'))).toBe(false);
    expect(run('install', 'nope').status).toBe(1);
  });
});
