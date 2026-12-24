import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fileKeyOf, sanitizePayload } from '../integrations/claude-code/hook.mjs';
import { normalizeClaudeCode } from '../server/adapters/claude-code/normalize.ts';
import { OfficeEngine, type EngineChange } from '../shared/engine.ts';
import type { NormalizedEvent } from '../shared/protocol.ts';
import { parseServerMessage } from '../src/data/validate.ts';
import { makeTempDir } from './helpers/tmp.ts';

const T0 = 1_700_000_000_000;
const MIN = 60_000;
const SECRET = 'a'.repeat(64);

function setup() {
  let now = T0;
  const engine = new OfficeEngine({}, () => now);
  const changes: EngineChange[] = [];
  engine.subscribe((c) => changes.push(c));
  const send = (sessionId: string, kind: NormalizedEvent['kind'], extra: Partial<NormalizedEvent> = {}) =>
    engine.ingest({ provider: 'claude-code', kind, ts: now, sessionId, projectPath: '/work/shop', ...extra });
  return {
    engine,
    changes,
    send,
    edit: (sessionId: string, fileKey: string, extra: Partial<NormalizedEvent> = {}) =>
      send(sessionId, 'tool.end', { toolName: 'Edit', fileKeys: [fileKey], ...extra }),
    advance: (ms: number) => {
      now += ms;
      engine.tick();
    },
    list: () => engine.snapshot().collisions ?? [],
  };
}

describe('collision radar — engine', () => {
  it('links two sessions that changed the same file, and logs it once', () => {
    const { edit, list, engine } = setup();
    edit('one', 'f1', { detail: 'app.ts' });
    expect(list()).toEqual([]);
    edit('two', 'f1', { detail: 'app.ts' });
    edit('two', 'f1', { detail: 'app.ts' });
    edit('one', 'f1', { detail: 'app.ts' });
    expect(list()).toHaveLength(1);
    expect(list()[0]).toMatchObject({ agentKeys: ['claude-code:one', 'claude-code:two'], fileName: 'app.ts', projectName: 'shop' });
    const logged = engine.snapshot().activity.filter((a) => a.kind === 'collision');
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ agentKey: 'claude-code:two', level: 'warning' });
    expect(logged[0].params?.other).toBe(engine.getAgent('claude-code:one')?.name);
  });

  it('ignores different files, repeated edits by one agent, and calls that changed nothing', () => {
    const { edit, send, list } = setup();
    edit('one', 'f1');
    edit('one', 'f1');
    edit('two', 'f2');
    send('two', 'tool.start', { toolName: 'Edit', fileKeys: ['f1'] });
    send('two', 'tool.error', { toolName: 'Edit', fileKeys: ['f1'] });
    expect(list()).toEqual([]);
  });

  it('treats parent and subagent as delegation, but sibling subagents as a collision', () => {
    const { edit, send, list } = setup();
    edit('one', 'f1');
    edit('one', 'f1', { agentId: 'a' });
    expect(list()).toEqual([]);
    edit('one', 'f1', { agentId: 'b' });
    expect(list()[0].agentKeys).toEqual(['claude-code:one:a', 'claude-code:one:b']);
    send('one', 'subagent.stop', { agentId: 'a' });
    expect(list()).toEqual([]);
  });

  it('expires after the window and keeps the id while the file stays contested', () => {
    const { edit, list, advance } = setup();
    edit('one', 'f1');
    advance(10 * MIN);
    edit('two', 'f1');
    const { id } = list()[0];
    edit('three', 'f1');
    expect(list()[0].agentKeys).toHaveLength(3);
    advance(5 * MIN);
    expect(list()[0]).toMatchObject({ id, agentKeys: ['claude-code:two', 'claude-code:three'] });
    advance(10 * MIN);
    expect(list()).toEqual([]);
  });

  it('clears when a session ends and ignores writes reported after that', () => {
    const { edit, send, list, advance } = setup();
    edit('one', 'f1');
    edit('two', 'f1');
    expect(list()).toHaveLength(1);
    advance(1000);
    send('one', 'session.end');
    expect(list()).toEqual([]);
    edit('one', 'f1');
    expect(list()).toEqual([]);
  });

  it('broadcasts the list only when it changes', () => {
    const { edit, send, changes, advance } = setup();
    edit('one', 'f1');
    edit('two', 'f1');
    send('two', 'tool.start', { toolName: 'Read' });
    advance(1000);
    expect(changes.filter((c) => c.type === 'collisions')).toHaveLength(1);
    advance(15 * MIN);
    expect(changes.filter((c) => c.type === 'collisions').at(-1)).toEqual({ type: 'collisions', collisions: [] });
  });
});

describe('collision radar — hook and adapter', () => {
  const payload = (over: Record<string, unknown> = {}) => ({
    hook_event_name: 'PostToolUse',
    session_id: 's1',
    cwd: '/work/shop',
    tool_name: 'Edit',
    tool_input: { file_path: '/work/shop/src/very-secret-name.ts', old_string: 'x', new_string: 'y' },
    ...over,
  });

  it('sends an opaque key and never the path', () => {
    const out = sanitizePayload(payload(), { fileKeySecret: SECRET });
    expect(out?.tool_detail).toEqual({ edited: 'code', file_keys: [expect.stringMatching(/^[a-f0-9]{32}$/)] });
    expect(JSON.stringify(out)).not.toContain('very-secret-name');
  });

  it('sends no key for reads, unfinished calls, or when the radar is off', () => {
    const o = { fileKeySecret: SECRET };
    expect(sanitizePayload(payload({ tool_name: 'Read' }), o)?.tool_detail).toBeUndefined();
    expect(sanitizePayload(payload({ hook_event_name: 'PreToolUse' }), o)?.tool_detail).toBeUndefined();
    expect(sanitizePayload(payload({ hook_event_name: 'PostToolUseFailure' }), o)?.tool_detail).toBeUndefined();
    expect(sanitizePayload(payload())?.tool_detail).toEqual({ edited: 'code' });
  });

  it('gives one file one key however the path is written, and depends on the secret', () => {
    const { dir, cleanup } = makeTempDir();
    try {
      const file = path.join(dir, 'App.ts');
      fs.writeFileSync(file, '');
      fs.mkdirSync(path.join(dir, 'sub'));
      const key = fileKeyOf(file, dir, SECRET);
      expect(fileKeyOf('App.ts', dir, SECRET)).toBe(key);
      expect(fileKeyOf('../App.ts', path.join(dir, 'sub'), SECRET)).toBe(key);
      if (process.platform === 'win32') expect(fileKeyOf(file.toUpperCase().replaceAll('\\', '/'), dir, SECRET)).toBe(key);
      expect(fileKeyOf(path.join(dir, 'Other.ts'), dir, SECRET)).not.toBe(key);
      expect(fileKeyOf(file, dir, 'b'.repeat(64))).not.toBe(key);
    } finally {
      cleanup();
    }
  });

  it('adapter accepts only well-formed keys on completed writes', () => {
    const run = (p: Record<string, unknown>, file_key: unknown) =>
      normalizeClaudeCode({ v: 1, source: 'hook', ts: T0, payload: { ...payload(p), tool_input: undefined, tool_detail: { file_keys: [file_key] } } }, T0)[0].fileKeys;
    const good = '0123456789abcdef0123456789abcdef';
    expect(run({}, good)).toEqual([good]);
    expect(run({}, '/work/shop/src/app.ts')).toBeUndefined();
    expect(run({ hook_event_name: 'PreToolUse' }, good)).toBeUndefined();
    expect(run({ tool_name: 'Read' }, good)).toBeUndefined();
  });
});

describe('collision radar — client', () => {
  it('drops malformed collisions', () => {
    const msg = parseServerMessage({
      type: 'collisions',
      collisions: [{ id: 'col-1', agentKeys: ['a', 'b'], since: 1, lastAt: 2 }, { id: 'col-2', agentKeys: ['a', 'a'] }, { agentKeys: ['a', 'b'] }, null],
    });
    expect(msg).toMatchObject({ type: 'collisions', collisions: [{ id: 'col-1' }] });
    expect(msg?.type === 'collisions' && msg.collisions).toHaveLength(1);
  });
});
