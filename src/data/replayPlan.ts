/**
 * Replay planner: turns hours of events into about 30 seconds worth watching.
 *
 * The events run through an OfficeEngine on a virtual clock, without any UI. That pass finds the
 * moments that need a human (failures, clashes, unproven work). The replay holds still at the
 * worst of them and spreads the rest by number of events, so quiet hours take no time.
 * Pure: no DOM, no timers, same input, same plan.
 */
import { OfficeEngine, type EngineOptions } from '../../shared/engine.ts';
import type { ActivityEntry, NormalizedEvent, OfficeSnapshot } from '../../shared/protocol.ts';

export const REPLAY_SECONDS = 30;
export const HOLD_SECONDS = 2.5;
export const MAX_MOMENTS = 6;
/** Before the first event, and after the last one. */
const LEAD_IN = 0.6;
const LEAD_OUT = 1.4;

/**
 *  - error:     a turn failed
 *  - failed / untested / stale: finished, with failing, missing or outdated tests
 *  - claim:     a subagent said that tests pass, and no passing run backs that up
 *  - handoff:   a subagent handed over untested work
 *  - clash:     two agents changed the same file
 *  - merge:     the same, in separate worktrees
 *  - stuck:     an agent was going round in circles
 */
export type MomentKind = 'error' | 'failed' | 'claim' | 'clash' | 'merge' | 'stuck' | 'untested' | 'stale' | 'handoff';
export const MOMENT_KINDS: readonly MomentKind[] = ['error', 'failed', 'claim', 'clash', 'merge', 'stuck', 'untested', 'stale', 'handoff'];

/** Higher is worse. */
const WEIGHT: Record<MomentKind, number> = { error: 60, failed: 55, claim: 50, clash: 45, merge: 40, stuck: 35, untested: 30, stale: 25, handoff: 20 };
/** Keeps five failures of one kind from hiding everything else. */
const SAME_KIND = 8;
/** Proven later: still worth a stop only when there is nothing worse. */
const SETTLED = 25;

export interface ReplayMoment {
  id: string;
  kind: MomentKind;
  /** Story time, epoch ms. */
  ts: number;
  /** Second of the replay where it starts to hold, and for how long. */
  second: number;
  hold: number;
  /** Who to look at; the first one is the agent it is about. */
  agentKeys: string[];
  agentName: string;
  color: string;
  /** Other agent(s), by name. */
  other?: string;
  file?: string;
  files?: number;
  /** What stopped it (`rate_limit`...), or how it was stuck. */
  reason?: string;
  /** stuck: failures or identical calls. */
  times?: number;
}

export interface ReplaySummary {
  finished: number;
  /** Finished work that no test backs up, as it stands at the end. */
  unproven: number;
  errors: number;
  collisions: number;
}

export interface ReplayPlan {
  events: readonly NormalizedEvent[];
  /** Virtual arrival time of each event: its own time, never going back. */
  at: readonly number[];
  engineOptions: Partial<EngineOptions>;
  tickMs: number;
  /** Story time covered, epoch ms. */
  from: number;
  to: number;
  /** Length of the replay in seconds. */
  duration: number;
  moments: ReplayMoment[];
  summary: ReplaySummary;
  /** Replay second -> story time, piecewise linear. */
  knots: readonly { second: number; ts: number }[];
}

/** Runs the events of a plan through an engine, up to any point in story time. */
export class StoryRunner {
  readonly engine: OfficeEngine;
  private i = 0;
  private time: number;
  private nextTick: number;
  private readonly plan: Pick<ReplayPlan, 'events' | 'at' | 'engineOptions' | 'tickMs'>;

  constructor(plan: Pick<ReplayPlan, 'events' | 'at' | 'engineOptions' | 'tickMs'>) {
    this.plan = plan;
    this.time = plan.at[0] ?? 0;
    this.nextTick = this.time + plan.tickMs;
    this.engine = new OfficeEngine(plan.engineOptions, () => this.time);
  }

  get now(): number {
    return this.time;
  }

  advanceTo(ts: number): void {
    const { events, at, tickMs } = this.plan;
    for (;;) {
      const next = this.i < events.length ? at[this.i] : Infinity;
      if (Math.min(next, this.nextTick) > ts) break;
      if (next <= this.nextTick) {
        this.time = next;
        this.engine.ingest(events[this.i++]);
      } else {
        this.time = this.nextTick;
        this.engine.tick(this.time);
        this.nextTick += tickMs;
      }
    }
    this.time = Math.max(this.time, ts);
  }
}

type Found = Omit<ReplayMoment, 'id' | 'second' | 'hold'>;

/**
 * @param from replay from this time on; earlier events only set the scene.
 * @returns null when nothing happened since then.
 */
export function planReplay(input: readonly NormalizedEvent[], from = -Infinity): ReplayPlan | null {
  const at: number[] = [];
  for (const e of input) at.push(Math.max(e.ts, at[at.length - 1] ?? -Infinity));
  const first = at.findIndex((t) => t >= from);
  if (first < 0) return null;
  const start = at[first];
  const last = at[at.length - 1];
  const span = last - start;
  // Celebrations last seconds, a blink at this speed: let them stay until something else happens.
  const linger = Math.min(10 * 60_000, Math.max(8_000, span / 20));
  const base = {
    events: input,
    at,
    tickMs: Math.max(1_000, Math.round((last - at[0]) / 4_000)),
    engineOptions: { doneToAvailableMs: linger, subagentDoneLingerMs: Math.max(12_000, linger), sessionRemoveMs: Math.max(10 * 60_000, linger) },
  };

  const runner = new StoryRunner(base);
  const found: Found[] = [];
  const summary: ReplaySummary = { finished: 0, unproven: 0, errors: 0, collisions: 0 };
  runner.engine.subscribe((c) => {
    if (c.type !== 'activity' || runner.now < start) return;
    if (c.entry.kind === 'turn.stop') summary.finished += 1;
    else if (c.entry.kind === 'turn.error') summary.errors += 1;
    else if (c.entry.kind === 'collision') summary.collisions += 1;
    const m = momentOf(c.entry, runner);
    if (m) found.push(m);
  });
  runner.advanceTo(last);
  const end = runner.engine.snapshot();
  summary.unproven = (end.reviews ?? []).filter((r) => r.ts >= start && !isProven(r.receipt.status)).length;

  const moments = pickWorst(found, end);
  const { knots, duration, placed } = layOut(at.slice(first), moments);
  return { ...base, from: start, to: last, duration, moments: placed, summary, knots };
}

function momentOf(e: ActivityEntry, runner: StoryRunner): Found | null {
  const agent = runner.engine.getAgent(e.agentKey);
  if (!agent) return null;
  const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
  const base = { ts: runner.now, agentKeys: [agent.key], agentName: agent.name, color: agent.color };
  switch (e.kind) {
    case 'turn.error':
      return { ...base, kind: 'error', reason: text(e.params?.reason) };
    case 'stuck':
      return { ...base, kind: 'stuck', reason: agent.stuck?.reason, times: agent.stuck?.count };
    case 'handoff':
      return {
        ...base,
        kind: e.messageKey.endsWith('contradicted') ? 'claim' : 'handoff',
        agentKeys: agent.parentKey ? [agent.key, agent.parentKey] : [agent.key],
        other: text(e.params?.other),
      };
    case 'collision': {
      const now = runner.engine.snapshot().collisions?.find((c) => c.agentKeys.includes(agent.key));
      return {
        ...base,
        kind: e.messageKey.endsWith('merge') ? 'merge' : 'clash',
        agentKeys: [agent.key, ...(now?.agentKeys ?? []).filter((k) => k !== agent.key)],
        other: text(e.params?.other),
        file: text(e.params?.detail),
      };
    }
    case 'turn.stop': {
      const status = agent.receipt?.status;
      if (agent.kind !== 'main' || (status !== 'failed' && status !== 'untested' && status !== 'stale')) return null;
      return { ...base, kind: status, files: agent.receipt?.files };
    }
    default:
      return null;
  }
}

function isProven(status: string): boolean {
  return status === 'verified' || status === 'docs-only';
}

function pickWorst(found: Found[], end: OfficeSnapshot): Found[] {
  // The same thing about the same agent: finished work as it last stood, anything else when it began.
  const unique = new Map<string, Found>();
  for (const m of found) {
    const finish = m.kind === 'failed' || m.kind === 'untested' || m.kind === 'stale';
    const key = finish ? `finish ${m.agentKeys[0]}` : `${m.kind} ${m.agentKeys[0]} ${m.other ?? ''}`;
    if (finish || !unique.has(key)) unique.set(key, m);
  }
  const score = (m: Found) => {
    const review = end.reviews?.find((r) => r.agentKey === m.agentKeys[0]);
    return WEIGHT[m.kind] - (review && review.ts > m.ts && isProven(review.receipt.status) ? SETTLED : 0);
  };
  const left = [...unique.values()].map((m) => ({ m, score: score(m) }));
  const picked: Found[] = [];
  while (left.length > 0 && picked.length < MAX_MOMENTS) {
    left.sort((a, b) => b.score - a.score || b.m.ts - a.m.ts);
    const best = (left.shift() as { m: Found }).m;
    picked.push(best);
    for (const x of left) if (x.m.kind === best.kind) x.score -= SAME_KIND;
  }
  return picked.sort((a, b) => a.ts - b.ts);
}

/** Every event gets the same time on screen; a moment adds a pause. */
function layOut(at: number[], moments: Found[]) {
  const holds = moments.length * HOLD_SECONDS;
  const room = REPLAY_SECONDS - holds - LEAD_IN - LEAD_OUT;
  const step = Math.min(room, Math.max(2, at.length * 0.15)) / Math.max(1, at.length);
  const knots = [
    { second: 0, ts: at[0] },
    { second: LEAD_IN, ts: at[0] },
  ];
  const placed: ReplayMoment[] = [];
  let second = LEAD_IN;
  let next = 0;
  const holdUntil = (ts: number) => {
    for (; next < moments.length && moments[next].ts <= ts; next++) {
      const m = moments[next];
      knots.push({ second, ts: m.ts });
      placed.push({ ...m, id: `${m.kind}-${next}`, second, hold: HOLD_SECONDS });
      second += HOLD_SECONDS;
      knots.push({ second, ts: m.ts });
    }
  };
  at.forEach((ts, i) => {
    // Noticed between two events (an agent that went quiet).
    if (next < moments.length && moments[next].ts < ts) holdUntil(ts - 1);
    second += step;
    knots.push({ second, ts });
    if (at[i + 1] !== ts) holdUntil(ts);
  });
  const duration = second + LEAD_OUT;
  knots.push({ second: duration, ts: at[at.length - 1] });
  return { knots, duration, placed };
}

/** Story time shown at a second of the replay. */
export function storyTimeAt(plan: Pick<ReplayPlan, 'knots'>, second: number): number {
  const { knots } = plan;
  let lo = 0;
  let hi = knots.length - 1;
  if (second >= knots[hi].second) return knots[hi].ts;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (knots[mid].second <= second) lo = mid;
    else hi = mid;
  }
  const a = knots[lo];
  const b = knots[hi];
  const k = b.second > a.second ? Math.max(0, second - a.second) / (b.second - a.second) : 1;
  return Math.round(a.ts + (b.ts - a.ts) * k);
}
