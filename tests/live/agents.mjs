#!/usr/bin/env node
// Runs the real agents against a scripted model and checks what Clawfice makes of it.
//
//   npm run test:agents                      every agent found on this computer
//   npm run test:agents -- codex openclaw    only these
//   npm run test:agents -- --install         latest Claude Code, Codex and OpenClaw from npm, in a temporary folder
//   npm run test:agents -- --keep            keep the temporary folder, to look around in it
//
// Costs nothing and needs no account. Everything (settings, projects, Clawfice itself) lives in a
// temporary folder: your own agents and settings are not touched.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { startModel } from './model.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WIN = process.platform === 'win32';
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const only = args.filter((a) => !a.startsWith('--'));
const PACKAGES = { claude: '@anthropic-ai/claude-code', codex: '@openai/codex', openclaw: 'openclaw' };
const PROMPT = 'Fix the sum';
/** Must never show up in what Clawfice received. */
const SECRET = [PROMPT, 'KIT-TASK', 'WAIT-TASK', 'npm test', 'export const', 'All tests pass', 'sum.mjs', 'mul.mjs', 'AssertionError'];

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'clawfice-live-')));
const dir = (...p) => {
  const d = path.join(tmp, ...p);
  fs.mkdirSync(d, { recursive: true });
  return d;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () =>
  new Promise((r) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => r(port));
    });
  });

/* ------------------------------- environment ------------------------------ */

// Nothing of the surrounding agent, account or Clawfice gets in.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC|OPENAI|CODEX|HERMES|OPENCLAW|CLAWFICE)/i.test(k)));
Object.assign(env, {
  CLAWFICE_HOME: dir('clawfice'),
  CLAWFICE_PORT: String(await freePort()),
  CLAWFICE_NO_OPEN: '1',
  CLAUDE_CONFIG_DIR: dir('claude'),
  CODEX_HOME: dir('codex'),
  HERMES_HOME: dir('hermes'),
  OPENCLAW_STATE_DIR: dir('openclaw'),
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  ANTHROPIC_API_KEY: 'mock-key',
  MOCK_KEY: 'mock-key',
  OPENCLAW_GATEWAY_TOKEN: 'mock-token',
});
const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
if (flags.has('--install')) {
  const wanted = Object.keys(PACKAGES).filter((id) => only.length === 0 || only.includes(id));
  console.log(`Installing ${wanted.join(', ')} in ${tmp}`);
  const bin = dir('packages');
  fs.writeFileSync(path.join(bin, 'package.json'), '{"private":true}');
  // One line on purpose: npm is a batch file on Windows.
  const r = spawnSync(`npm install --no-audit --no-fund ${wanted.map((id) => `${PACKAGES[id]}@latest`).join(' ')}`, { cwd: bin, env, shell: true, stdio: ['ignore', 'ignore', 'inherit'] });
  if (r.status !== 0) throw new Error('npm install failed');
  // npm may hold back install scripts; Claude Code's fetches nothing, it only links its program.
  const claudeInstall = path.join(bin, 'node_modules', '@anthropic-ai', 'claude-code', 'install.cjs');
  if (fs.existsSync(claudeInstall)) spawnSync(process.execPath, [claudeInstall], { cwd: path.dirname(claudeInstall), env, stdio: 'ignore' });
  env[pathKey] = path.join(bin, 'node_modules', '.bin') + path.delimiter + env[pathKey];
}

function which(name) {
  for (const d of env[pathKey].split(path.delimiter)) {
    for (const ext of WIN ? ['.exe', '.cmd'] : ['']) if (d && fs.existsSync(path.join(d, name + ext))) return path.join(d, name + ext);
  }
  return undefined;
}

const running = new Set();
/** Start a command. Batch files need a shell on Windows. */
function start(name, argv, opts = {}) {
  const file = name === process.execPath ? name : which(name);
  const quote = (s) => (/[\s&()^,]/.test(s) ? `"${s}"` : s);
  const child = /\.cmd$/i.test(file)
    ? spawn([file, ...argv].map(quote).join(' '), { env, shell: true, windowsHide: true, ...opts })
    : spawn(file, argv, { env, windowsHide: true, detached: !WIN, ...opts });
  child.output = '';
  child.stdout?.on('data', (d) => (child.output += d));
  child.stderr?.on('data', (d) => (child.output += d));
  child.stdin?.on('error', () => {});
  running.add(child);
  child.ended = new Promise((r) => {
    child.on('exit', (code) => {
      running.delete(child);
      r(code);
    });
  });
  return child;
}

function kill(child) {
  if (child.exitCode !== null) return;
  if (WIN) return void spawnSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' });
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

async function run(name, argv, { timeout = 120_000, ...opts } = {}) {
  const child = start(name, argv, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
  const timer = setTimeout(() => kill(child), timeout);
  const code = await child.ended;
  clearTimeout(timer);
  await sleep(100);
  return { code, output: child.output };
}

async function script(...argv) {
  const r = await run(process.execPath, argv, { cwd: ROOT });
  if (r.code !== 0) throw new Error(`${argv.join(' ')} failed:\n${r.output.slice(-1500)}`);
}

/** A small project with a bug and a test that finds it. */
function project(name) {
  const repo = dir('work', name);
  const files = {
    'package.json': JSON.stringify({ name, type: 'module', scripts: { test: 'node --test' } }),
    'sum.mjs': 'export const sum = (a, b) => a - b;\n',
    'sum.test.mjs': "import test from 'node:test';\nimport assert from 'node:assert';\nimport { sum } from './sum.mjs';\ntest('sum', () => assert.equal(sum(2, 2), 4));\n",
    // Runs until it is stopped, and leaves a sign that it started.
    'slow.mjs': "import fs from 'node:fs';\nfs.writeFileSync('started', '');\nsetTimeout(() => {}, 25000);\n",
  };
  for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(repo, f), text);
  const git = (...a) => spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...a], { cwd: repo, stdio: 'ignore' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'start');
  model.setRepo(repo);
  return repo;
}

/* --------------------------------- agents --------------------------------- */

/** Exchange JSON lines with a process: `on` gets each one, the result sends. */
function jsonLines(child, on) {
  let rest = '';
  child.stdout.on('data', (d) => {
    const parts = (rest + d).split('\n');
    rest = parts.pop();
    for (const p of parts) {
      let m;
      try {
        m = JSON.parse(p);
      } catch {
        continue;
      }
      on(m);
    }
  });
  return (o) => child.stdin.write(`${JSON.stringify(o)}\n`);
}

/** Talk to Claude Code the way an editor does: that allows approvals and interrupts. */
function claudeSession(repo, prompt, onApproval) {
  const child = start('claude', ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-prompt-tool', 'stdio'], { cwd: repo });
  const send = jsonLines(child, (m) => {
    if (m.type === 'control_request' && m.request?.subtype === 'can_use_tool') {
      const response = { subtype: 'success', request_id: m.request_id, response: { behavior: 'allow', updatedInput: m.request.input } };
      void onApproval().then(() => send({ type: 'control_response', response }));
    }
    if (m.type === 'result') setTimeout(() => child.stdin.end(), 1500);
  });
  send({ type: 'user', message: { role: 'user', content: prompt } });
  return { child, interrupt: () => send({ type: 'control_request', request_id: 'stop-1', request: { subtype: 'interrupt' } }) };
}

function codexSession(repo, prompt, onApproval) {
  const child = start('codex', ['app-server'], { cwd: repo });
  let threadId;
  let turnId;
  const send = jsonLines(child, (m) => {
    if (/requestApproval$/.test(m.method ?? '')) void onApproval().then(() => send({ id: m.id, result: { decision: 'accept' } }));
    else if (m.method === 'turn/completed') setTimeout(() => child.stdin.end(), 1500);
    else if (m.id === 1) {
      send({ method: 'initialized' });
      send({ id: 5, method: 'hooks/list', params: { cwds: [repo] } });
    } else if (m.id === 5) {
      // What a person does with /hooks: trust them. Codex skips hooks that are not trusted.
      const state = Object.fromEntries(m.result.data.flatMap((d) => d.hooks).map((h) => [h.key, { trusted_hash: h.currentHash }]));
      send({ id: 6, method: 'config/batchWrite', params: { edits: [{ keyPath: 'hooks.state', value: state, mergeStrategy: 'upsert' }], reloadUserConfig: true } });
    } else if (m.id === 6) {
      send({ id: 2, method: 'thread/start', params: { cwd: repo, approvalPolicy: 'untrusted', sandbox: 'danger-full-access' } });
    } else if (m.id === 2) {
      threadId = m.result?.thread?.id;
      send({ id: 3, method: 'turn/start', params: { threadId, input: [{ type: 'text', text: prompt }] } });
    } else if (m.id === 3) turnId = m.result?.turn?.id;
  });
  send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'clawfice_test', title: 'Clawfice test', version: '1.0.0' } } });
  return { child, interrupt: () => send({ id: 4, method: 'turn/interrupt', params: { threadId, turnId } }) };
}

const AGENTS = {
  claude: {
    provider: 'claude-code',
    async connect() {
      env.ANTHROPIC_BASE_URL = model.url;
      await script('scripts/hooks.mjs', 'install', '--scope', 'user', '--yes');
    },
    session: (repo) => run('claude', ['-p', PROMPT, '--permission-mode', 'acceptEdits', '--allowedTools', 'Bash,Read,Edit,Write,Agent'], { cwd: repo }),
    interactive: claudeSession,
  },
  hermes: {
    provider: 'hermes',
    async connect() {
      const yaml = ['model:', '  provider: custom', '  default: mock-1', `  base_url: ${model.url}/v1`, '  api_key: mock-key', '  context_length: 200000'];
      fs.writeFileSync(path.join(env.HERMES_HOME, 'config.yaml'), `${yaml.join('\n')}\n`);
      await script('scripts/agents.mjs', 'install', 'hermes', '--yes');
    },
    session: (repo) => run('hermes', ['chat', '-q', PROMPT, '-Q', '--yolo', '--in', repo], { cwd: repo }),
  },
  codex: {
    provider: 'codex',
    async connect() {
      const toml = [
        'model = "mock-1"',
        'model_provider = "mock"',
        'approval_policy = "never"',
        'sandbox_mode = "danger-full-access"',
        '[model_providers.mock]',
        'name = "mock"',
        `base_url = "${model.url}/v1"`,
        'wire_api = "responses"',
        'env_key = "MOCK_KEY"',
        '[analytics]',
        'enabled = false',
      ];
      fs.writeFileSync(path.join(env.CODEX_HOME, 'config.toml'), `${toml.join('\n')}\n`);
      await script('scripts/agents.mjs', 'install', 'codex', '--yes');
    },
    session: (repo) => run('codex', ['exec', '--dangerously-bypass-hook-trust', PROMPT], { cwd: repo }),
    interactive: codexSession,
    tellsInterrupt: true,
  },
  openclaw: {
    provider: 'openclaw',
    async connect() {
      const mock = { baseUrl: `${model.url}/v1`, apiKey: 'mock-key', api: 'openai-completions', models: [{ id: 'mock-1', name: 'mock', contextWindow: 200_000, maxTokens: 8000 }] };
      const config = {
        gateway: { mode: 'local', port: await freePort(), bind: 'loopback', auth: { mode: 'token', token: env.OPENCLAW_GATEWAY_TOKEN } },
        models: { mode: 'merge', providers: { mock } },
        agents: { defaults: { model: { primary: 'mock/mock-1' }, workspace: path.join(tmp, 'work', 'openclaw'), skipBootstrap: true } },
        tools: { exec: { security: 'full', ask: 'off' } },
      };
      fs.writeFileSync(path.join(env.OPENCLAW_STATE_DIR, 'openclaw.json'), JSON.stringify(config));
      await script('scripts/agents.mjs', 'install', 'openclaw', '--yes');
    },
    async session(repo) {
      const gateway = start('openclaw', ['gateway', 'run'], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] });
      await until(() => gateway.output.includes('http server listening'), 90_000);
      await sleep(3000);
      const r = await run('openclaw', ['agent', '--agent', 'main', '-m', PROMPT, '--timeout', '90'], { cwd: repo });
      // The subagent reports back after the first answer.
      await sleep(10_000);
      kill(gateway);
      return { code: r.code, output: `${r.output}\n${gateway.output.slice(-2000)}` };
    },
  },
};

/* --------------------------------- checks --------------------------------- */

const api = async (route) => (await fetch(`http://127.0.0.1:${env.CLAWFICE_PORT}/api/${route}`)).json();
const snapshot = async () => {
  const s = await api('state');
  return s.snapshot ?? s;
};
let failures = 0;
function check(label, ok, detail) {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✔' : '✖'} ${label}${ok || detail === undefined ? '' : `\n      got: ${JSON.stringify(detail)}`}`);
}
async function until(test, ms = 10_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await test()) return true;
  return false;
}

async function testStory(id, agent) {
  const before = failures;
  const r = await agent.session(project(id));
  await sleep(2000);
  const { agents, reviews } = await snapshot();
  const events = (await api('history')).events.filter((e) => e.provider === agent.provider);
  const lead = agents.find((a) => a.provider === agent.provider && a.kind === 'main');
  const sub = agents.find((a) => a.provider === agent.provider && a.kind === 'subagent');
  const tests = events.filter((e) => e.check?.kind === 'test').map((e) => e.check.result);
  check('the agent and its subagent are in the office', !!lead && !!sub, agents.map((a) => a.key));
  check('it shows the project', lead?.projectName === id, lead?.projectName);
  check('one failed and one passed test were seen', tests.join() === 'failed,passed', tests);
  check('the subagent said "tests pass" without a test: caught', sub?.receipt?.status === 'untested' && sub.receipt.claimed === true, sub?.receipt);
  check('the lead was told', lead?.handoffs?.[0]?.receipt.status === 'untested', lead?.handoffs);
  check('files changed after the last test: not proven', lead?.receipt?.status === 'stale' && lead.receipt.files === 2, lead?.receipt);
  check('the work is on the review desk', (reviews ?? []).some((x) => x.provider === agent.provider), reviews);
  if (failures === before) return;
  console.log(`  --- ${id} (exit ${r.code}) said:\n${r.output.slice(-1500)}\n  --- model: ${model.steps.join(' | ')}`);
  for (const e of events) console.log(`      ${e.kind} ${e.agentId ? 'subagent' : 'lead'} ${e.toolName ?? ''}`);
}

/** Is the agent shown as waiting while it needs an answer, and as free after being interrupted? */
async function testInteractive(id, agent) {
  const before = failures;
  const ours = async () => (await snapshot()).agents.filter((a) => a.provider === agent.provider && a.kind === 'main');
  const known = new Set((await ours()).map((a) => a.key));
  const state = async () => (await ours()).find((a) => !known.has(a.key))?.state;
  const repo = project(`${id}-ask`);
  let waited;
  const s = agent.interactive(repo, 'WAIT-TASK: node slow.mjs', async () => {
    waited ??= await until(async () => (await state()) === 'waiting');
  });
  const timer = setTimeout(() => kill(s.child), 60_000);
  const started = await until(() => fs.existsSync(path.join(repo, 'started')), 40_000);
  check('it waits for you while it asks for approval', waited === true, await state());
  check('the approved command ran', started);
  s.interrupt();
  if (agent.tellsInterrupt) check('it is free again after an interrupt', await until(async () => ['available', 'done'].includes(await state())), await state());
  await s.child.ended;
  // Claude Code has no hook for an interrupt, so there the next event has to clear it.
  if (!agent.tellsInterrupt) check('it leaves when the session ends', await until(async () => (await state()) === 'disconnected'), await state());
  clearTimeout(timer);
  if (failures === before) return;
  const { events } = await api('history');
  console.log(`  --- ${id} said:\n${s.child.output.slice(-2500)}`);
  for (const e of events.filter((x) => x.provider === agent.provider && x.projectName === `${id}-ask`)) console.log(`      ${e.kind} ${e.toolName ?? ''} ${e.isInterrupt ? 'interrupt' : ''}`);
}

const model = await startModel();
const tested = [];
try {
  const office = start(process.execPath, ['scripts/start.mjs', '--no-open'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  const up = () => api('health').then(() => true, () => false);
  if (!(await until(up, 180_000))) throw new Error(`Clawfice did not start:\n${office.output}`);
  for (const [id, agent] of Object.entries(AGENTS)) {
    if (only.length > 0 && !only.includes(id)) continue;
    if (!which(id)) {
      console.log(`\n${id}: not found, skipped`);
      // Asked for by name: then a missing one is a failure.
      if (only.includes(id)) failures += 1;
      continue;
    }
    const version = (await run(id, ['--version'])).output.match(/\d+(\.\d+)+/)?.[0];
    console.log(`\n${id} ${version ?? '(unknown version)'}`);
    await agent.connect();
    await testStory(id, agent);
    if (agent.interactive) await testInteractive(id, agent);
    tested.push(id);
  }
  const sent = JSON.stringify([await api('state'), await api('history')]);
  const leaked = SECRET.filter((s) => sent.includes(s));
  console.log('\nprivacy');
  check('no prompt, command, code, message or file name reached Clawfice', leaked.length === 0, leaked);
} finally {
  // Hermes leaves a gateway behind that outlives its session.
  try {
    const { pid } = JSON.parse(fs.readFileSync(path.join(env.HERMES_HOME, 'gateway.pid'), 'utf8'));
    if (Number.isInteger(pid) && pid > 0) process.kill(pid);
  } catch {
    // None was started, or it is gone already.
  }
  for (const child of running) kill(child);
  model.close();
  await sleep(500);
  if (flags.has('--keep')) console.log(`\nKept: ${tmp}`);
  else {
    try {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    } catch {
      console.log(`\nStill in use, delete it later: ${tmp}`);
    }
  }
}
console.log(failures > 0 ? `\n${failures} problem(s)` : `\nAll good: ${tested.join(', ') || 'no agents found'}`);
process.exit(failures > 0 || tested.length === 0 ? 1 : 0);
