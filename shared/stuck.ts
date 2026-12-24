/**
 * StuckTracker — is an agent going round in circles? Per agent, within one turn:
 *  - failing:   several tool failures in a row
 *  - checks:    the same check (tests, build...) keeps failing, whatever is edited in between
 *  - repeating: the same call again and again while no new edit was made
 *  - silent:    nothing at all for a long time in the middle of a turn (set by the engine's tick)
 *
 * It is a hint, not a verdict: "take a look", never an error. Calls are compared by an opaque
 * key made by the hook; no command or path is ever seen here.
 */
import type { CheckKind, NormalizedEvent, Stuck } from './protocol.ts';

export const STUCK_LIMITS = {
  failures: 4,
  checks: 4,
  repeats: 5,
  /** Only this many recent calls are compared: a long healthy turn repeats itself now and then. */
  window: 20,
} as const;

interface Trail {
  failures: number;
  checks: Map<CheckKind, number>;
  calls: string[];
  stuck?: Stuck;
}

/** The turn is over, or a new one begins. */
const RESETS: ReadonlySet<NormalizedEvent['kind']> = new Set(['prompt.submit', 'turn.stop', 'turn.error', 'session.start', 'session.end', 'subagent.start', 'subagent.stop']);

export class StuckTracker {
  private trails = new Map<string, Trail>();

  /** Feed one event of an agent; returns why it looks stuck, if it does. */
  record(agentKey: string, e: NormalizedEvent): Stuck | undefined {
    if (e.kind === 'session.start' && e.reason === 'compact') return this.trails.get(agentKey)?.stuck;
    if (RESETS.has(e.kind) || e.isInterrupt) {
      this.trails.delete(agentKey);
      return undefined;
    }
    if (e.kind !== 'tool.end' && e.kind !== 'tool.error') return this.trails.get(agentKey)?.stuck;

    const t = this.trails.get(agentKey) ?? { failures: 0, checks: new Map<CheckKind, number>(), calls: [] };
    this.trails.set(agentKey, t);

    t.failures = e.kind === 'tool.error' ? t.failures + 1 : 0;
    if (e.check?.result === 'failed') t.checks.set(e.check.kind, (t.checks.get(e.check.kind) ?? 0) + 1);
    else if (e.check?.result === 'passed') t.checks.delete(e.check.kind);

    const seen = e.callKey !== undefined && t.calls.includes(e.callKey);
    // A new edit, or anything new after a loop was reported, is progress.
    if (!seen && (e.edited || (e.callKey && t.stuck?.reason === 'repeating'))) t.calls = [];
    if (e.callKey) t.calls = [...t.calls, e.callKey].slice(-STUCK_LIMITS.window);

    const found = this.judge(t, e);
    // Same reason as before: keep when it started.
    t.stuck = found && { ...found, since: t.stuck?.reason === found.reason ? t.stuck.since : e.ts };
    return t.stuck;
  }

  forget(agentKey: string): void {
    this.trails.delete(agentKey);
  }

  clear(): void {
    this.trails.clear();
  }

  private judge(t: Trail, e: NormalizedEvent): Omit<Stuck, 'since'> | undefined {
    for (const [check, count] of t.checks) if (count >= STUCK_LIMITS.checks) return { reason: 'checks', count, check };
    if (e.callKey) {
      const count = t.calls.filter((k) => k === e.callKey).length;
      if (count >= STUCK_LIMITS.repeats) return { reason: 'repeating', count, tool: e.toolName };
    }
    if (t.failures >= STUCK_LIMITS.failures) return { reason: 'failing', count: t.failures, tool: e.toolName };
    // Another call in between does not end a loop; only progress does (see above).
    if (t.stuck?.reason === 'repeating' && t.calls.length > 1) return t.stuck;
    return undefined;
  }
}
