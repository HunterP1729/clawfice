import { describe, expect, it } from 'vitest';
import { callKeyOf, sanitizePayload } from '../integrations/claude-code/hook.mjs';
import { normalizeClaudeCode } from '../server/adapters/claude-code/normalize.ts';
import { OfficeEngine } from '../shared/engine.ts';
import type { NormalizedEvent } from '../shared/protocol.ts';

const SECRET = 'ab'.repeat(24);
const MIN = 60_000;

function office() {
  let now = 1_000_000;
  const engine = new OfficeEngine({}, () => now);
  const send = (kind: NormalizedEvent['kind'], extra: Partial<NormalizedEvent> = {}) => {
    now += 1000;
    engine.ingest({ provider: 'claude-code', kind, ts: now, sessionId: 's', ...extra });
  };
  send('session.start');
  send('prompt.submit');
  return {
    engine,
    send,
    times: (n: number, kind: NormalizedEvent['kind'], extra: Partial<NormalizedEvent>) => {
      for (let i = 0; i < n; i++) send(kind, extra);
    },
    stuck: () => engine.getAgent('claude-code:s')?.stuck,
    pass: (ms: number) => {
      now += ms;
      engine.tick();
    },
  };
}

describe('stuck detector', () => {
  it('flags the same call made again and again, and clears when something new happens', () => {
    const o = office();
    o.times(4, 'tool.end', { toolName: 'Bash', callKey: 'a' });
    expect(o.stuck()).toBeUndefined();
    o.send('tool.end', { toolName: 'Bash', callKey: 'a' });
    expect(o.stuck()).toMatchObject({ reason: 'repeating', count: 5, tool: 'Bash' });
    o.send('tool.end', { toolName: 'Read', callKey: 'b' });
    expect(o.stuck()).toBeUndefined();
  });

  it('sees a loop of two alternating calls', () => {
    const o = office();
    for (let i = 0; i < 5; i++) for (const callKey of ['a', 'b']) o.send('tool.end', { toolName: 'Bash', callKey });
    expect(o.stuck()?.reason).toBe('repeating');
  });

  it('running the same command after each new edit is normal work', () => {
    const o = office();
    for (let i = 0; i < 8; i++) {
      o.send('tool.end', { toolName: 'Edit', edited: 'code', callKey: `edit-${i}` });
      o.send('tool.end', { toolName: 'Bash', callKey: 'test' });
    }
    expect(o.stuck()).toBeUndefined();
  });

  it('flags a check that keeps failing between edits until it passes', () => {
    const o = office();
    for (let i = 0; i < 4; i++) {
      o.send('tool.end', { toolName: 'Edit', edited: 'code', callKey: `edit-${i}` });
      o.send('tool.error', { toolName: 'Bash', check: { kind: 'test', result: 'failed' } });
    }
    expect(o.stuck()).toMatchObject({ reason: 'checks', count: 4, check: 'test' });
    o.send('tool.end', { toolName: 'Bash', check: { kind: 'test', result: 'passed' } });
    expect(o.stuck()).toBeUndefined();
  });

  it('flags failures in a row, logs it once, and forgets it when the turn ends', () => {
    const o = office();
    o.times(6, 'tool.error', { toolName: 'Edit' });
    expect(o.stuck()).toMatchObject({ reason: 'failing', count: 6 });
    expect(o.engine.snapshot().activity.filter((a) => a.kind === 'stuck')).toHaveLength(1);
    o.send('turn.stop');
    expect(o.stuck()).toBeUndefined();
    o.send('prompt.submit');
    o.send('tool.error', { toolName: 'Edit' });
    expect(o.stuck()).toBeUndefined();
  });

  it('flags silence in the middle of a turn, not after it', () => {
    const o = office();
    o.pass(6 * MIN);
    o.pass(3 * MIN);
    expect(o.stuck()).toBeUndefined();
    o.pass(2 * MIN);
    expect(o.stuck()?.reason).toBe('silent');
    o.send('tool.end', { toolName: 'Bash' });
    expect(o.stuck()).toBeUndefined();
    o.send('turn.stop');
    o.pass(30 * MIN);
    o.pass(30 * MIN);
    expect(o.stuck()).toBeUndefined();
  });

  it('the hook sends a key for the call, never the command', () => {
    const raw = {
      hook_event_name: 'PostToolUse',
      session_id: 's',
      tool_name: 'Bash',
      tool_input: { command: 'deploy --password hunter2', description: 'Deploy' },
      tool_response: {},
    };
    const payload = sanitizePayload(raw, { callKeySecret: SECRET });
    expect(JSON.stringify(payload)).not.toContain('hunter2');
    const [ev] = normalizeClaudeCode({ v: 1, source: 'hook', ts: 5000, payload }, 5000);
    expect(ev.callKey).toMatch(/^[a-f0-9]{32}$/);
    // Same command, other wording of its description: same call.
    expect(callKeyOf('Bash', { ...raw.tool_input, description: 'Try again' }, SECRET)).toBe(ev.callKey);
    expect(callKeyOf('Bash', { command: 'ls' }, SECRET)).not.toBe(ev.callKey);
    // Waiting for a background task is not a loop; and it can be turned off.
    expect(callKeyOf('TaskOutput', { id: 1 }, SECRET)).toBeUndefined();
    expect(JSON.stringify(sanitizePayload(raw, {}))).not.toContain('call_key');
  });
});
