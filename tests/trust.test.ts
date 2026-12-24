import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { claimsTestsPass, fileKeyOf, sanitizePayload, treeKeyOf } from '../integrations/claude-code/hook.mjs';
import { normalizeClaudeCode } from '../server/adapters/claude-code/normalize.ts';
import { OfficeEngine } from '../shared/engine.ts';
import { handoffVerdict } from '../shared/handoff.ts';
import type { NormalizedEvent, Receipt, ReviewItem } from '../shared/protocol.ts';
import { byRisk, riskOf } from '../shared/review.ts';
import { parseServerMessage } from '../src/data/validate.ts';
import { makeTempDir } from './helpers/tmp.ts';

const T0 = 1_700_000_000_000;
const MIN = 60_000;
const SECRET = 'a'.repeat(64);

function setup() {
  let now = T0;
  const engine = new OfficeEngine({}, () => now);
  const send = (sessionId: string, kind: NormalizedEvent['kind'], extra: Partial<NormalizedEvent> = {}) =>
    engine.ingest({ provider: 'claude-code', kind, ts: (now += 10), sessionId, projectPath: '/work/shop', ...extra });
  return {
    engine,
    send,
    edit: (s: string, extra: Partial<NormalizedEvent> = {}) => send(s, 'tool.end', { toolName: 'Edit', edited: 'code', fileKeys: ['f1'], ...extra }),
    test: (s: string, result: 'passed' | 'failed' = 'passed', extra: Partial<NormalizedEvent> = {}) =>
      send(s, 'tool.end', { toolName: 'Bash', check: { kind: 'test', result }, ...extra }),
    advance: (ms: number) => {
      now += ms;
      engine.tick();
    },
    collisions: () => engine.snapshot().collisions ?? [],
    reviews: () => engine.snapshot().reviews ?? [],
    lead: () => engine.getAgent('claude-code:s'),
    logged: (kind: string) => engine.snapshot().activity.filter((a) => a.kind === kind),
  };
}

describe('collision radar across worktrees', () => {
  let main: string;
  let linked: string;
  beforeAll(() => {
    main = path.join(makeTempDir().dir, 'repo');
    linked = path.join(path.dirname(main), 'feature');
    fs.mkdirSync(path.join(main, 'src'), { recursive: true });
    fs.writeFileSync(path.join(main, 'src/app.ts'), 'x');
    const git = (...a: string[]) => execFileSync('git', ['-C', main, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { stdio: 'pipe' });
    git('init', '-q');
    git('add', '.');
    git('commit', '-qm', 'x');
    git('worktree', 'add', '-q', '-b', 'feature', linked);
  });

  it('gives copies of a file one key, and each worktree its own', () => {
    expect(fileKeyOf('src/app.ts', main, SECRET)).toBe(fileKeyOf(path.join(linked, 'src/app.ts'), main, SECRET));
    expect(fileKeyOf('src/app.ts', main, SECRET)).not.toBe(fileKeyOf('src/other.ts', linked, SECRET));
    expect(treeKeyOf('.', main, SECRET)).not.toBe(treeKeyOf('.', linked, SECRET));
    expect(treeKeyOf('src', main, SECRET)).toBe(treeKeyOf('.', main, SECRET));
    // Not created yet, or deleted since.
    expect(fileKeyOf('src/new/a.ts', main, SECRET)).toBe(fileKeyOf('src/new/a.ts', linked, SECRET));
  });

  it('files the tests under the folder the command moved to', () => {
    const run = (command: string) =>
      sanitizePayload({ hook_event_name: 'PostToolUse', session_id: 's', cwd: main, tool_name: 'Bash', tool_input: { command }, tool_response: {} }, { fileKeySecret: SECRET })?.tool_detail as Record<string, unknown>;
    expect(run('npm test').tree_key).toBe(treeKeyOf('.', main, SECRET));
    expect(run('cd ../feature && npm test').tree_key).toBe(treeKeyOf('.', linked, SECRET));
    expect(JSON.stringify(run('cd ../feature && npm test'))).not.toContain('feature');
  });

  it('calls it a merge risk, also between a lead and its own subagent, and keeps it after they leave', () => {
    const { edit, send, collisions, advance, logged } = setup();
    edit('s', { treeKey: 't1' });
    edit('s', { treeKey: 't2', agentId: 'kid', agentName: 'Kit' });
    expect(collisions()).toHaveLength(1);
    expect(collisions()[0]).toMatchObject({ merge: true, agentKeys: ['claude-code:s', 'claude-code:s:kid'] });
    expect(logged('collision')[0].messageKey).toBe('activity.collision.merge');
    send('s', 'subagent.stop', { agentId: 'kid' });
    advance(30 * MIN);
    expect(collisions()[0].agentNames).toContain('Kit');
    advance(31 * MIN);
    expect(collisions()).toEqual([]);
  });

  it('puts overwriting each other in one worktree first', () => {
    const { edit, collisions } = setup();
    edit('one', { treeKey: 't1' });
    edit('two', { treeKey: 't2' });
    edit('three', { treeKey: 't1' });
    expect(collisions()[0]).toMatchObject({ agentKeys: ['claude-code:one', 'claude-code:three'] });
    expect(collisions()[0].merge).toBeUndefined();
  });

  it('does not let tests in one worktree prove work in another', () => {
    const { edit, test, send, lead } = setup();
    edit('s', { treeKey: 't2' });
    test('s', 'passed', { treeKey: 't1' });
    send('s', 'turn.stop');
    expect(lead()?.receipt?.status).toBe('untested');
    test('s', 'passed', { treeKey: 't2' });
    send('s', 'turn.stop');
    expect(lead()?.receipt?.status).toBe('verified');
  });
});

describe('handoff check', () => {
  it.each([
    'All 42 tests pass.',
    'Done. **Tests are green**, and lint is clean.',
    '12 passed, 0 failed',
    'Refactored the cart. No regressions, the test suite passes now.',
    'Todos os testes passaram.',
  ])('reads a claim: %s', (s) => expect(claimsTestsPass(s)).toBe(true));

  it.each([
    'I did not run the tests, but they should pass.',
    'Make sure the tests pass before you merge.',
    '10 passed, 2 failed',
    "The tests don't pass yet.",
    'Once tests pass I will continue.',
    'I passed the config to the server.',
    'Os testes não passaram.',
    '',
    undefined,
  ])('does not read one: %s', (s) => expect(claimsTestsPass(s)).toBe(false));

  it('sends only the yes, never the message', () => {
    const out = sanitizePayload({ hook_event_name: 'SubagentStop', session_id: 's', agent_id: 'kid', last_assistant_message: 'SECRET plan. All tests pass.' });
    expect(out).toEqual({ hook_event_name: 'SubagentStop', session_id: 's', agent_id: 'kid', claims_tested: true });
    expect(normalizeClaudeCode({ v: 1, source: 'hook', ts: T0, payload: out }, T0)[0].claimsTested).toBe(true);
  });

  it('warns the lead about a claim nothing backs up, and settles it when tests run later', () => {
    const { edit, send, test, lead, logged, advance } = setup();
    const kid = { agentId: 'kid' };
    send('s', 'prompt.submit');
    send('s', 'subagent.start', kid);
    edit('s', kid);
    send('s', 'subagent.stop', { ...kid, claimsTested: true });
    const verdict = () => handoffVerdict(lead()?.handoffs?.[0].receipt as Receipt);
    expect(verdict()).toBe('contradicted');
    expect(logged('handoff')).toHaveLength(1);
    expect(logged('handoff')[0]).toMatchObject({ level: 'warning', messageKey: 'activity.handoff.contradicted' });
    advance(12_000);
    advance(8_000); // the subagent is gone by now
    test('s');
    expect(verdict()).toBe('backed');
    send('s', 'prompt.submit');
    expect(lead()?.handoffs).toBeUndefined();
  });

  it('says nothing about research', () => {
    const { send, lead, logged } = setup();
    send('s', 'subagent.start', { agentId: 'kid' });
    send('s', 'subagent.stop', { agentId: 'kid' });
    expect(handoffVerdict(lead()?.handoffs?.[0].receipt as Receipt)).toBe('nothing');
    expect(logged('handoff')).toEqual([]);
  });
});

describe('review desk', () => {
  it('collects finished work, replaces what was carried over and survives the agent', () => {
    const { edit, send, test, reviews } = setup();
    send('s', 'turn.stop');
    expect(reviews()).toEqual([]);
    edit('s');
    send('s', 'turn.stop');
    expect(reviews().map((r) => r.receipt.status)).toEqual(['untested']);
    send('s', 'prompt.submit');
    test('s');
    send('s', 'turn.stop');
    expect(reviews().map((r) => r.receipt.status)).toEqual(['verified']);
    send('s', 'prompt.submit');
    edit('s');
    send('s', 'turn.stop');
    expect(reviews().map((r) => r.receipt.status)).toEqual(['untested', 'verified']);
    send('s', 'session.end');
    expect(reviews()).toHaveLength(2);
  });

  it('adds clashes and tests that come in after the work was finished', () => {
    const { edit, send, test, reviews } = setup();
    edit('s', { detail: 'app.ts' });
    send('s', 'turn.stop');
    edit('other', { agentName: 'Ada' });
    expect(reviews()[0].clashes).toMatchObject([{ fileName: 'app.ts', others: ['Ada'] }]);
    test('s');
    expect(reviews()[0].receipt.status).toBe('verified');
  });

  it('puts the riskiest first', () => {
    const item = (id: string, status: Receipt['status'], extra: Partial<ReviewItem> = {}, files = 1): ReviewItem => ({
      id, ts: T0, agentKey: id, agentName: id, color: '#77DD77', provider: 'claude-code', sessionId: id, clashes: [], unbacked: 0, receipt: { status, ts: T0, files, checks: [] }, ...extra,
    });
    const clash = [{ id: 'c', others: ['x'] }];
    const list = [item('ok', 'verified'), item('big', 'verified', {}, 30), item('untested', 'untested'), item('failed', 'failed'), item('clash', 'untested', { clashes: clash })];
    expect(byRisk(list).map((r) => r.id)).toEqual(['clash', 'failed', 'untested', 'big', 'ok']);
    expect(riskOf(list[4])).toMatchObject({ level: 'high', reasons: ['untested', 'clash'] });
    expect(riskOf(list[0]).level).toBe('low');
  });

  it('reaches the browser intact, and malformed items are dropped', () => {
    const { edit, send, reviews, engine } = setup();
    edit('s');
    send('s', 'turn.stop');
    expect(parseServerMessage(JSON.stringify({ type: 'reviews', reviews: [...reviews(), { id: 'x' }, 3] }))).toEqual({ type: 'reviews', reviews: reviews() });
    engine.reset();
    expect(reviews()).toEqual([]);
  });
});
