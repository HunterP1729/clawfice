import { describe, expect, it } from 'vitest';
import { classifyCommand, extractIdeas, readTestSummary, sanitizePayload } from '../integrations/claude-code/hook.mjs';
import { normalizeClaudeCode } from '../server/adapters/claude-code/normalize.ts';
import { OfficeEngine } from '../shared/engine.ts';
import type { CheckResult, Idea, NormalizedEvent, Talk } from '../shared/protocol.ts';

const T0 = 1_700_000_000_000;
const MAIN = 'claude-code:s1';

function setup() {
  let now = T0;
  const engine = new OfficeEngine({}, () => now);
  const talks: Talk[] = [];
  const ideas: Idea[] = [];
  engine.subscribe((c) => {
    if (c.type === 'talk') talks.push(c.talk);
    if (c.type === 'idea') ideas.push(c.idea);
  });
  /** Each event happens one second after the previous one unless `ts` is given. */
  const send = (kind: NormalizedEvent['kind'], extra: Partial<NormalizedEvent> = {}) => {
    now += 1000;
    engine.ingest({ provider: 'claude-code', kind, ts: now, sessionId: 's1', projectPath: '/work/shop', ...extra });
    return now;
  };
  return {
    engine,
    talks,
    ideas,
    send,
    edit: (file = 'f1', extra: Partial<NormalizedEvent> = {}) => send('tool.end', { toolName: 'Edit', edited: 'code', fileKeys: [file], ...extra }),
    test: (result: CheckResult, extra: Partial<NormalizedEvent> = {}) => send('tool.end', { toolName: 'Bash', check: { kind: 'test', result }, ...extra }),
    status: (key = MAIN) => engine.getAgent(key)?.receipt?.status,
  };
}

describe('proof of done — receipts', () => {
  it('is verified only when tests passed after the last code change', () => {
    const { send, edit, test, status, engine } = setup();
    send('prompt.submit');
    edit('f1');
    edit('f2');
    test('passed');
    expect(status()).toBeUndefined();
    send('turn.stop');
    expect(status()).toBe('verified');
    expect(engine.getAgent(MAIN)?.receipt).toMatchObject({ files: 2, checks: [{ kind: 'test', result: 'passed', stale: false }] });
  });

  it('does not count a test whose end was reported after a later change', () => {
    const { engine, send, status } = setup();
    const at = (s: number) => ({ ts: T0 + s * 1000 });
    const sub = { agentId: 'a1', agentType: 'Explore' };
    send('prompt.submit', at(1));
    send('tool.start', { toolName: 'Bash', toolUseId: 't1', ...at(2) });
    send('subagent.start', { ...sub, ...at(4) });
    send('tool.end', { ...sub, toolName: 'Write', edited: 'code', fileKeys: ['f1'], ...at(5) });
    // The hook for the end of the test was held up.
    send('tool.end', { toolName: 'Bash', toolUseId: 't1', check: { kind: 'test', result: 'passed' }, ...at(6) });
    send('subagent.stop', { ...sub, ...at(7) });
    send('turn.stop', at(8));
    expect(engine.getAgent(`${MAIN}:a1`)?.receipt?.status).toBe('untested');
    expect(status()).toBe('stale');
  });

  it.each<[string, (o: ReturnType<typeof setup>) => void, string]>([
    ['no edits', () => {}, 'no-changes'],
    ['edits without tests', (o) => void o.edit(), 'untested'],
    ['an edit after the tests', (o) => void (o.test('passed'), o.edit()), 'stale'],
    ['failing tests', (o) => void (o.edit(), o.test('failed')), 'failed'],
    ['tests fixed on the second run', (o) => void (o.edit(), o.test('failed'), o.edit(), o.test('passed')), 'verified'],
    ['tests with an unknown outcome', (o) => void (o.edit(), o.test('unclear')), 'unclear'],
    ['only docs', (o) => void o.edit('readme', { edited: 'docs' }), 'docs-only'],
    ['docs edited after the tests', (o) => void (o.edit(), o.test('passed'), o.edit('readme', { edited: 'docs' })), 'verified'],
    ['only a lint run', (o) => void (o.edit(), o.send('tool.end', { toolName: 'Bash', check: { kind: 'lint', result: 'passed' } })), 'untested'],
  ])('%s', (_, act, expected) => {
    const o = setup();
    o.send('prompt.submit');
    act(o);
    o.send('turn.stop');
    expect(o.status()).toBe(expected);
  });

  it('carries unproven work into the next turn, and forgets proven work', () => {
    const { send, edit, test, status } = setup();
    send('prompt.submit');
    edit();
    send('turn.stop');
    expect(status()).toBe('untested');
    send('prompt.submit');
    expect(status()).toBeUndefined();
    send('turn.stop');
    expect(status()).toBe('untested');
    send('prompt.submit');
    test('passed');
    send('turn.stop');
    expect(status()).toBe('verified');
    send('prompt.submit');
    send('turn.stop');
    expect(status()).toBe('no-changes');
  });

  it('corrects the receipt when an async hook arrives after the turn ended', () => {
    const { send, edit, status, engine } = setup();
    send('prompt.submit');
    const at = edit();
    const stop = send('turn.stop');
    expect(status()).toBe('untested');
    send('tool.end', { ts: at + 500, toolName: 'Bash', check: { kind: 'test', result: 'passed' } });
    expect(status()).toBe('verified');
    expect(engine.getAgent(MAIN)?.receipt?.ts).toBe(stop);
  });

  it("counts a subagent's edits for the orchestrator, and its tests for everyone", () => {
    const { send, edit, test, status } = setup();
    send('prompt.submit');
    edit('f1', { agentId: 'a' });
    send('subagent.stop', { agentId: 'a' });
    expect(status(`${MAIN}:a`)).toBe('untested');
    test('passed');
    expect(status(`${MAIN}:a`)).toBe('verified');
    send('turn.stop');
    expect(status()).toBe('verified');
  });
});

describe('proof of done — reading commands', () => {
  it.each([
    ['npm test', 'test', true],
    ['npm.cmd run test:unit -- --run', 'test', true],
    ['cd app && CI=1 npx vitest run', 'test', true],
    ['uv run pytest -q', 'test', true],
    ['python -m pytest tests/', 'test', true],
    ['cargo test 2>&1', 'test', true],
    ['./gradlew :app:test', 'test', true],
    ['npm test && git commit -m "x; y | z"', 'test', true],
    ['npm run lint && npm test', 'test', true],
    ['npm test 2>&1 | tail -20', 'test', false],
    ['set -o pipefail; npm test | tail -20', 'test', true],
    ['npm test; echo done', 'test', false],
    ['npm test || true', 'test', false],
    ['npm test\necho done', 'test', false],
    ['npm test &', 'test', false],
    ['npx tsc --noEmit', 'typecheck', true],
    ['npm run build', 'build', true],
    ['eslint .', 'lint', true],
  ])('%s', (command, kind, trusted) => {
    expect(classifyCommand(command)).toMatchObject({ kind, trusted });
  });

  it.each(['echo "npm test"', 'git commit -m "run npm test"', 'cat test.txt', 'npx vitest --help', 'pytest --collect-only', 'npm install', 'cat <<EOF\nnpm test\nEOF', 'ls tests'])(
    'ignores: %s',
    (command) => {
      expect(classifyCommand(command)).toBeNull();
    },
  );

  it('counts commands the user configured as tests', () => {
    expect(classifyCommand('npm run check')).toBeNull();
    expect(classifyCommand('npm run check', ['npm run check'])).toMatchObject({ kind: 'test' });
    expect(classifyCommand('npm run checkout', ['npm run check'])).toBeNull();
  });

  it.each([
    ['      Tests  391 passed | 2 skipped (393)', 'passed'],
    ['      Tests  1 failed | 390 passed (391)', 'failed'],
    ['==== 3 failed, 12 passed in 0.42s ====', 'failed'],
    ['# pass 12\n# fail 0', 'passed'],
    ['ℹ pass 12\nℹ fail 2', 'failed'],
    ['test result: ok. 4 passed; 0 failed', 'passed'],
    ['Tests run: 5, Failures: 0, Errors: 0\nOK', 'passed'],
    ['ok  \texample.com/pkg\t0.1s', 'passed'],
    ['--- FAIL: TestX (0.00s)\nFAIL', 'failed'],
    ['something else entirely', null],
  ])('reads a runner summary: %s', (output, expected) => {
    expect(readTestSummary(output)).toBe(expected);
  });

  const shell = (command: string, over: Record<string, unknown> = {}) =>
    sanitizePayload(
      { hook_event_name: 'PostToolUse', session_id: 's1', cwd: '/work', tool_name: 'Bash', tool_input: { command }, tool_response: { stdout: '', stderr: '' }, ...over },
      { fileKeySecret: 'a'.repeat(64) },
    );
  const check = (...a: Parameters<typeof shell>) => (shell(...a)?.tool_detail as { check?: unknown } | undefined)?.check;

  it('trusts the exit code only when it is the exit code of the tests', () => {
    expect(check('npm test')).toEqual({ kind: 'test', result: 'passed' });
    expect(check('npm test | tail', { tool_response: { stdout: 'whatever' } })).toEqual({ kind: 'test', result: 'unclear' });
    expect(check('npm test | tail', { tool_response: { stdout: 'Tests  2 failed | 3 passed' } })).toEqual({ kind: 'test', result: 'failed' });
    expect(check('npm test', { hook_event_name: 'PostToolUseFailure', error: 'Exit code 1\nboom' })).toEqual({ kind: 'test', result: 'failed' });
    expect(check('npm test && deploy', { hook_event_name: 'PostToolUseFailure', error: 'Exit code 1\n12 passed\ndeploy broke' })).toEqual({ kind: 'test', result: 'passed' });
    expect(check('npm test', { tool_response: { backgroundTaskId: 'b1' } })).toEqual({ kind: 'test', result: 'unclear' });
    expect(check('npm test', { hook_event_name: 'PostToolUseFailure', is_interrupt: true })).toBeUndefined();
  });

  it('sees files changed by a shell command, without sending command, output or paths', () => {
    const out = shell('sed -i s/a/b/ secret-dir/*.ts', {
      tool_response: { stdout: 'secret-output', bashEditDiff: { files: [], moreFiles: 2, changedFiles: ['/work/secret-dir/a.ts', '/work/secret-dir/b.ts'] } },
    });
    expect(out?.tool_detail).toMatchObject({ edited: 'code', file_keys: [expect.any(String), expect.any(String)] });
    expect(JSON.stringify(out)).not.toMatch(/secret|sed/);
    expect(normalizeClaudeCode({ v: 1, source: 'hook', ts: T0, payload: out }, T0)[0]).toMatchObject({ edited: 'code', fileKeys: [expect.any(String), expect.any(String)] });
  });
});

describe('talk between agents', () => {
  it('announces the briefing, messages both ways, and one report', () => {
    const { send, talks } = setup();
    const sub = `${MAIN}:a`;
    send('subagent.start', { agentId: 'a' });
    send('tool.end', { toolName: 'Agent', launched: { agentId: 'a', name: 'scout' } });
    send('tool.end', { toolName: 'SendMessage', messageTo: 'scout', messageText: 'look here' });
    send('tool.end', { toolName: 'SendMessage', agentId: 'a', messageTo: 'main' });
    send('tool.end', { toolName: 'SubagentHandback', agentId: 'a', messageTo: 'main' });
    send('subagent.stop', { agentId: 'a' });
    expect(talks.map((t) => [t.kind, t.fromKey, t.toKey, t.text])).toEqual([
      ['brief', MAIN, sub, undefined],
      ['message', MAIN, sub, 'look here'],
      ['message', sub, MAIN, undefined],
      ['report', sub, MAIN, undefined],
    ]);
  });

  it('never guesses an unknown recipient', () => {
    const { send, talks } = setup();
    send('tool.end', { toolName: 'SendMessage', messageTo: 'someone-else' });
    expect(talks).toEqual([]);
  });

  it('still announces a briefing when the start event arrives late', () => {
    const { send, talks } = setup();
    send('tool.start', { agentId: 'a', toolName: 'Read' });
    send('subagent.start', { agentId: 'a', ts: T0 + 900 });
    expect(talks.map((t) => t.kind)).toEqual(['brief']);
  });
});

describe('idea board', () => {
  it('extracts only lines marked as ideas', () => {
    expect(extractIdeas('Done.\nIDEA: cache prices\n- **IDEA:** split the module\nI had an idea: no\nidea: lower case')).toEqual(['cache prices', 'split the module']);
    expect(extractIdeas(undefined)).toEqual([]);
  });

  it('shares nothing unless it is turned on', () => {
    const stop = { hook_event_name: 'SubagentStop', session_id: 's1', agent_id: 'a', last_assistant_message: 'private\nIDEA: cache prices' };
    expect(sanitizePayload(stop)).not.toHaveProperty('ideas');
    const shared = sanitizePayload(stop, { shareIdeas: true });
    expect(shared?.ideas).toEqual(['cache prices']);
    expect(JSON.stringify(shared)).not.toContain('private');

    const message = { hook_event_name: 'PostToolUse', session_id: 's1', tool_name: 'SendMessage', tool_input: { to: 'a', summary: 'short', message: 'long private text' } };
    expect(sanitizePayload(message)?.tool_detail).toEqual({ to: 'a' });
    expect(sanitizePayload(message, { shareIdeas: true })?.tool_detail).toEqual({ to: 'a', summary: 'short' });
  });

  it('keeps ideas after their agent left, without repeats', () => {
    const { send, ideas, engine } = setup();
    send('subagent.stop', { agentId: 'a', ideas: ['Cache prices'] });
    send('turn.stop', { ideas: ['cache prices!', 'Split the module'] });
    expect(ideas.map((i) => i.text)).toEqual(['Cache prices', 'Split the module']);
    engine.tick(T0 + 60_000);
    engine.tick(T0 + 120_000);
    expect(engine.getAgent(`${MAIN}:a`)).toBeUndefined();
    expect(engine.snapshot().ideas?.map((i) => i.text)).toEqual(['Split the module', 'Cache prices']);
  });
});
