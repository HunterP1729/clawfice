/**
 * Plays a ReplayPlan in the office. The same engine that drives the live office runs on a virtual
 * clock and writes to the store; the live source is on hold meanwhile and takes over again when
 * the replay is closed.
 *
 * Driven by animation frames, or by hand (`manual`) with `advance(seconds)`: a session never
 * reads the wall clock, so the same steps always give the same pictures.
 */
import type { EngineChange } from '../../shared/engine.ts';
import type { OfficeSnapshot } from '../../shared/protocol.ts';
import { translate } from '../i18n/index.ts';
import { useOfficeStore, type Filters, type Locale, type ReplayNotice } from '../state/store.ts';
import { setClock } from './clock.ts';
import { fetchHistory } from './history.ts';
import { planReplay, storyTimeAt, StoryRunner, type ReplayMoment, type ReplayPlan } from './replayPlan.ts';
import { awayStory } from './replayStory.ts';

/** The camera sets off this many seconds before a moment, to be there in time. */
export const CAMERA_LEAD = 0.7;
/** Jumping to a moment starts a little before it, so the viewer sees it happen. */
const JUMP_LEAD = 0.9;
/** A larger step is computed at once instead of being acted out. */
const SKIP_SECONDS = 1;
/** With at least this much time until the next moment, the camera goes back to the whole office. */
const BREATHER = 1.2;

/** Where the store normally gets its data: live connection or demo simulator. */
export interface ReplaySource {
  mode: 'live' | 'demo';
  pause(): void;
  resume(): void;
}

let source: ReplaySource | null = null;
let session: ReplaySession | null = null;

/** Called by the active data source; `null` when it goes away (also closes a running replay). */
export function setReplaySource(next: ReplaySource | null): void {
  if (!next) session?.close(false);
  source = next;
}

export interface ReplayOptions {
  /** Drive with `advance()` instead of animation frames. */
  manual?: boolean;
  /** The events are made up (demo mode). */
  simulated?: boolean;
}

export class ReplaySession {
  readonly plan: ReplayPlan;
  private readonly manual: boolean;
  private runner: StoryRunner;
  private unsubscribe: () => void = () => {};
  private second = 0;
  private playing = false;
  private closed = false;
  private frame = 0;
  private lastFrame = 0;
  /** Moment the camera is at. */
  private looking: ReplayMoment | null = null;
  private readonly before: { snapshot: OfficeSnapshot; filters: Filters };

  constructor(plan: ReplayPlan, opts: ReplayOptions = {}) {
    this.plan = plan;
    this.manual = opts.manual === true;
    const st = useOfficeStore.getState();
    const { activity, collisions, ideas, reviews, filters } = st;
    this.before = { snapshot: { agents: Object.values(st.agents), activity, collisions, ideas, reviews, serverTime: 0 }, filters };
    source?.pause();
    st.closeChat();
    st.select(null);
    st.follow(null);
    st.setView('overview');
    st.setFilters({ project: null, session: null });
    st.setAway(null);
    st.setReplayNotice(null);
    st.setReplay({
      second: 0,
      duration: plan.duration,
      now: plan.from,
      from: plan.from,
      to: plan.to,
      playing: false,
      moment: null,
      moments: plan.moments,
      summary: plan.summary,
      simulated: opts.simulated === true,
    });
    this.runner = this.rebuild(0);
    setClock(() => this.runner.now);
    st.camera('reset');
    this.publish();
  }

  /* -------------------------------- controls -------------------------------- */

  play(): void {
    if (this.closed || this.playing) return;
    if (this.second >= this.plan.duration) this.seek(0);
    this.playing = true;
    this.publish();
    if (this.manual) return;
    this.lastFrame = 0;
    const loop = (t: number) => {
      if (!this.playing) return;
      // A hidden tab gets no frames: go on where it stopped instead of jumping ahead.
      const dt = this.lastFrame ? Math.min(0.1, (t - this.lastFrame) / 1000) : 0;
      this.lastFrame = t;
      this.advance(dt);
      if (this.playing) this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    if (!this.manual) cancelAnimationFrame(this.frame);
    this.publish();
  }

  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  /** Move on by `seconds` of replay time. Stops at the end. */
  advance(seconds: number): void {
    if (this.closed) return;
    const second = Math.min(this.plan.duration, this.second + Math.max(0, seconds));
    if (second >= this.plan.duration) this.playing = false;
    if (second - this.second > SKIP_SECONDS) return this.seek(second);
    this.second = second;
    this.runner.advanceTo(storyTimeAt(this.plan, second));
    this.look();
    this.publish();
  }

  seek(second: number): void {
    if (this.closed) return;
    this.second = Math.min(this.plan.duration, Math.max(0, Number.isFinite(second) ? second : 0));
    this.runner = this.rebuild(this.second);
    const wasLooking = this.looking;
    this.looking = null;
    this.look();
    if (wasLooking && !this.looking) useOfficeStore.getState().camera('reset');
    this.publish();
  }

  /** Jump to the next moment, or to the end when there is none. */
  nextMoment(): void {
    const next = this.plan.moments.find((m) => m.second - JUMP_LEAD > this.second + 0.05);
    this.seek(next ? next.second - JUMP_LEAD : this.plan.duration);
  }

  /** Jump back to the moment before the one on screen, or to the start. */
  previousMoment(): void {
    const at = this.current();
    const passed = this.plan.moments.filter((m) => m !== at && m.second < this.second);
    const prev = passed[passed.length - 1];
    this.seek(prev ? prev.second - JUMP_LEAD : 0);
  }

  /** Give the office back to its usual source. */
  close(resume = true): void {
    if (this.closed) return;
    this.pause();
    this.closed = true;
    this.unsubscribe();
    if (session === this) session = null;
    setClock(null);
    const st = useOfficeStore.getState();
    st.setReplay(null);
    st.closeChat();
    if (!resume) return;
    // What was on screen before, until the source sends the present: never the end of the replay.
    st.applySnapshot(this.before.snapshot);
    st.setFilters(this.before.filters);
    st.select(null);
    if (st.viewMode === 'overview') st.camera('reset');
    source?.resume();
  }

  /** The moment on hold right now, if any. */
  current(): ReplayMoment | null {
    return this.plan.moments.find((m) => this.second >= m.second - 1e-6 && this.second < m.second + m.hold - 1e-6) ?? null;
  }

  get position(): number {
    return this.second;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  /* ------------------------------------------------------------------------ */

  private rebuild(second: number): StoryRunner {
    this.unsubscribe();
    const runner = new StoryRunner(this.plan);
    runner.advanceTo(storyTimeAt(this.plan, second));
    useOfficeStore.getState().applySnapshot(runner.engine.snapshot());
    this.unsubscribe = runner.engine.subscribe(toStore);
    return runner;
  }

  private look(): void {
    const st = useOfficeStore.getState();
    const near = this.plan.moments.find((m) => this.second >= m.second - CAMERA_LEAD && this.second < m.second + m.hold);
    if (near) {
      const key = near.agentKeys.find((k) => st.agents[k]);
      if (near === this.looking || !key) return;
      this.looking = near;
      if (st.viewMode === 'overview') st.focus(key);
      return;
    }
    if (!this.looking) return;
    const next = this.plan.moments.find((m) => m.second > this.second);
    if (next && next.second - this.second < BREATHER + CAMERA_LEAD) return;
    this.looking = null;
    if (st.viewMode === 'overview') st.camera('reset');
  }

  private publish(): void {
    const { replay, setReplay } = useOfficeStore.getState();
    if (replay) setReplay({ ...replay, second: this.second, now: this.runner.now, playing: this.playing, moment: this.current() });
  }
}

function toStore(c: EngineChange): void {
  const st = useOfficeStore.getState();
  switch (c.type) {
    case 'agent.upsert':
      return st.upsertAgent(c.agent);
    case 'agent.remove':
      return st.removeAgent(c.key);
    case 'activity':
      return st.pushActivity(c.entry);
    case 'collisions':
      return st.setCollisions(c.collisions);
    case 'reviews':
      return st.setReviews(c.reviews);
    case 'talk':
      return st.pushTalk(c.talk);
    case 'idea':
      return st.pushIdea(c.idea);
  }
}

/* --------------------------------- starting -------------------------------- */

export function activeReplay(): ReplaySession | null {
  return session;
}

/** Put a plan on screen, paused at its start. Call `play()`, or `advance()` when `manual`. */
export function startReplay(plan: ReplayPlan, opts: ReplayOptions = {}): ReplaySession {
  session?.close();
  session = new ReplaySession(plan, opts);
  return session;
}

/** The demo's simulated morning, ending at `end` (epoch ms). */
export function demoPlan(end = Date.now()): ReplayPlan {
  return planReplay(awayStory(end)) as ReplayPlan;
}

export function startDemoReplay(opts: { end?: number; manual?: boolean } = {}): ReplaySession {
  return startReplay(demoPlan(opts.end), { manual: opts.manual, simulated: true });
}

export interface AwayReport {
  plan: ReplayPlan | null;
  /** Events before this are gone (the service restarted, or it was too long ago). */
  since?: number;
  /** Why there is no plan. */
  notice?: ReplayNotice;
}

/** What happened since `from` (everything that is known when left out). */
export async function reportSince(from?: number): Promise<AwayReport> {
  if (source?.mode === 'demo') {
    return { plan: demoPlan() };
  }
  const history = await fetchHistory();
  if (history.status !== 'ok') return { plan: null, notice: history.status };
  const plan = planReplay(history.events, from);
  return { plan, since: history.since, notice: plan ? undefined : 'empty' };
}

let opening = false;

/** Replay everything since `from`, or all that is known. Says why when that is not possible. */
export async function openReplay(from?: number): Promise<void> {
  if (opening) return;
  opening = true;
  const asked = source;
  try {
    const { plan, notice } = await reportSince(from);
    // The visitor switched between live and demo meanwhile.
    if (source !== asked) return;
    if (plan) startReplay(plan, { simulated: asked?.mode === 'demo' }).play();
    else useOfficeStore.getState().setReplayNotice(notice ?? 'empty');
  } finally {
    opening = false;
  }
}

/* --------------------------------- captions -------------------------------- */

/** What happened at a moment, in one plain sentence. */
export function momentCaption(locale: Locale, m: ReplayMoment): string {
  let detail = '';
  if ((m.kind === 'clash' || m.kind === 'merge') && m.file) detail = '.file';
  else if (m.kind === 'untested' && (m.files ?? 0) > 1) detail = '.files';
  else if (m.kind === 'error' && m.reason === 'rate_limit') detail = '.rate_limit';
  else if (m.kind === 'stuck' && m.reason === 'checks') detail = '.checks';
  else if (m.kind === 'stuck' && m.reason === 'silent') detail = '.silent';
  return translate(locale, `replay.moment.${m.kind}${detail}`, {
    name: m.agentName,
    other: m.other ?? '?',
    file: m.file ?? '',
    count: m.files ?? m.times ?? 0,
  });
}
