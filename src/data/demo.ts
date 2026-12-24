/**
 * Demo mode: a fully client-side simulation. It feeds scripted, looping, SIMULATED
 * NormalizedEvents (provider 'demo', simulated: true) into the same OfficeEngine used by
 * the local service, so the office behaves exactly like it does with real Claude Code hooks.
 *
 * Exactly three main agents (Frontend Developer, Backend Developer, QA Tester). The backend
 * occasionally spawns an "Explore" subagent, QA occasionally hits a tool failure and, rarely,
 * an agent's turn fails (turn.error) and recovers on its next prompt.
 *
 * Time is virtual: step(ms) advances the simulation deterministically (used by tests);
 * start() drives step() from a 500ms wall-clock interval.
 */
import { OfficeEngine, type EngineChange, type EngineOptions } from '../../shared/engine.ts';
import type { ActivityEntry, AgentSnapshot, Collision, ReviewItem, Idea, NormalizedEvent, OfficeSnapshot, Talk } from '../../shared/protocol.ts';

export interface DemoSink {
  applySnapshot(snapshot: OfficeSnapshot): void;
  upsertAgent(agent: AgentSnapshot): void;
  removeAgent(key: string): void;
  pushActivity(entry: ActivityEntry): void;
  setCollisions?(collisions: Collision[]): void;
  setReviews?(reviews: ReviewItem[]): void;
  pushTalk?(talk: Talk): void;
  pushIdea?(idea: Idea): void;
}

export interface DemoOptions {
  /** Changes to DEMO_ENGINE_OPTIONS. */
  engine?: Partial<EngineOptions>;
  /** Receives every engine change (normally the zustand store). Optional for tests. */
  sink?: DemoSink;
  /** PRNG seed; the same seed always produces the same story. */
  seed?: number;
  /** Virtual clock origin (epoch ms). Defaults to Date.now(). */
  startTime?: number;
  /** Wall-clock tick period used by start(). */
  tickMs?: number;
}

/** Snappier timings than the real service so the demo feels alive. */
export const DEMO_ENGINE_OPTIONS: Partial<EngineOptions> = {
  doneToAvailableMs: 6_000,
  subagentDoneLingerMs: 4_000,
  subagentRemoveMs: 4_000,
  sessionRemoveMs: 60_000,
  // The demo never goes silent on purpose, so never flag agents as "unknown".
  staleWorkingMs: 24 * 60 * 60_000,
  // A long-frozen tab jumps the clock forward (pause()); the story must resume, not reset.
  inactiveRemoveMs: 0,
  toolErrorBadgeMs: 5_000,
  // Short, so collisions come and go while someone is watching.
  collisionWindowMs: 30_000,
  // A turn takes well under a minute here: keep the review desk readable.
  maxReviews: 6,
};

interface DemoProfile {
  id: 'frontend' | 'backend' | 'qa';
  sessionId: string;
  agentName: string;
  agentRole: string;
  projectName: string;
  model: string;
  tasks: string[];
  /** Weighted tool pool for regular steps. */
  tools: string[];
  permissionTools: string[];
  /** Fictional files its Edit/Write calls go through in order. */
  files: string[];
}

export const DEMO_PROFILES: readonly DemoProfile[] = [
  {
    id: 'frontend',
    sessionId: 'demo-frontend',
    agentName: 'Frontend Developer',
    agentRole: 'React · UI',
    projectName: 'demo-shop',
    model: 'demo-model',
    tasks: ['Build checkout page', 'Polish product grid', 'Fix cart badge overflow', 'Add dark mode toggle', 'Refactor header navigation'],
    tools: ['Read', 'Read', 'Edit', 'Edit', 'Edit', 'Write', 'Grep', 'Glob', 'Bash'],
    permissionTools: ['Bash', 'Write'],
    files: ['checkout.tsx', 'ProductGrid.tsx', 'cart.css', 'Header.tsx'],
  },
  {
    id: 'backend',
    sessionId: 'demo-backend',
    agentName: 'Backend Developer',
    agentRole: 'Node · API',
    projectName: 'demo-api',
    model: 'demo-model',
    tasks: ['Add /orders endpoint', 'Optimize product search query', 'Add rate limiting middleware', 'Write invoices migration', 'Harden webhook signature check'],
    tools: ['Read', 'Read', 'Edit', 'Edit', 'Bash', 'Grep', 'Grep', 'WebSearch'],
    permissionTools: ['Bash', 'WebSearch'],
    files: ['orders.ts', 'search.ts', 'rateLimit.ts'],
  },
  {
    id: 'qa',
    sessionId: 'demo-qa',
    agentName: 'QA Tester',
    agentRole: 'Testing · QA',
    projectName: 'demo-shop',
    model: 'demo-model',
    tasks: ['Run e2e suite', 'Write checkout tests', 'Verify /orders contract', 'Triage flaky login test', 'Check accessibility of forms'],
    tools: ['Bash', 'Bash', 'Read', 'Read', 'Grep', 'Glob', 'Write', 'Edit'],
    permissionTools: ['Bash'],
    // Shares checkout.tsx with the frontend: shows the collision radar.
    files: ['checkout.tsx', 'checkout.test.tsx', 'login.test.tsx'],
  },
];

const EXPLORE_TASKS = ['Map the orders module', 'Find payment webhooks', 'Survey auth middleware', 'Locate pricing rules'];
const SUBAGENT_IDEAS = [
  'Cache product prices for a minute, they are read on every page',
  'Move webhook retries into a queue',
  'The orders module and the invoices module share half their code',
  'Add an index on orders.customer_id',
];
const MAIN_IDEAS = [
  'Show the delivery estimate before checkout',
  'Test checkout on a slow connection too',
  'One shared form component instead of five copies',
  'Split the search endpoint from the catalog',
];
const TURN_ERROR_KINDS = ['api_error', 'rate_limit', 'overloaded'];

/** Typical duration range (ms) of each fictional tool call. */
const TOOL_DURATION: Record<string, [number, number]> = {
  Read: [400, 1200],
  Edit: [800, 2000],
  Write: [900, 2200],
  Bash: [1500, 4500],
  Grep: [300, 900],
  Glob: [300, 800],
  WebSearch: [2000, 4000],
};

/** Mulberry32: tiny, fast, seedable PRNG. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Scheduled {
  at: number;
  seq: number;
  run: () => void;
}

/** Builds a sequence of actions at increasing virtual times. */
class Timeline {
  constructor(public t: number, private readonly push: (at: number, run: () => void) => void) {}
  wait(ms: number): this {
    this.t += Math.max(0, Math.round(ms));
    return this;
  }
  do(run: () => void): this {
    this.push(this.t, run);
    return this;
  }
}

/** Max virtual time processed per engine tick, so time-based transitions stay accurate. */
const SLICE_MS = 500;
/** A wall-clock gap larger than this (hidden tab, sleep) pauses the story instead of replaying it. */
const MAX_CATCH_UP_MS = 2_000;

export class DemoSimulator {
  readonly engine: OfficeEngine;
  private clock: number;
  private readonly rand: () => number;
  private readonly sink?: DemoSink;
  private readonly tickMs: number;
  private queue: Scheduled[] = [];
  private seq = 0;
  private toolSeq = 0;
  private subagentSeq = 0;
  private fileSeq = new Map<string, number>();
  private qaTurns = 0;
  private lastTask = new Map<string, string>();
  private unsubscribe: (() => void) | null = null;
  private interval: ReturnType<typeof setInterval> | null = null;
  private lastWall = 0;
  /** Finished work from the replayed story, kept on the review desk. */
  private leftovers: ReviewItem[] = [];

  constructor(opts: DemoOptions = {}) {
    this.clock = opts.startTime ?? Date.now();
    this.rand = mulberry32(opts.seed ?? 0x0ff1ce);
    this.sink = opts.sink;
    this.tickMs = opts.tickMs ?? 500;
    this.engine = new OfficeEngine({ ...DEMO_ENGINE_OPTIONS, ...opts.engine }, () => this.clock);
    if (this.sink) {
      const sink = this.sink;
      this.unsubscribe = this.engine.subscribe((c: EngineChange) => {
        if (c.type === 'agent.upsert') sink.upsertAgent(c.agent);
        else if (c.type === 'agent.remove') sink.removeAgent(c.key);
        else if (c.type === 'activity') sink.pushActivity(c.entry);
        else if (c.type === 'collisions') sink.setCollisions?.(c.collisions);
        else if (c.type === 'reviews') sink.setReviews?.([...c.reviews, ...this.leftovers]);
        else if (c.type === 'talk') sink.pushTalk?.(c.talk);
        else sink.pushIdea?.(c.idea);
      });
      sink.applySnapshot(this.engine.snapshot());
    }
    this.bootstrap();
  }

  /** Current virtual time (epoch ms). */
  get now(): number {
    return this.clock;
  }

  /** Drive the simulation from the wall clock. Agents appear within ~0.5s. */
  start(): void {
    if (this.interval) return;
    this.lastWall = Date.now();
    this.interval = setInterval(() => {
      const wall = Date.now();
      const delta = wall - this.lastWall;
      this.lastWall = wall;
      // Advance by the real elapsed time so the virtual clock stays aligned with Date.now()
      // (the UI compares engine timestamps such as toolErrorUntil with wall time). Only a
      // large gap (hidden tab, sleep) is skipped instead of replayed.
      if (delta > MAX_CATCH_UP_MS) {
        this.pause(delta - this.tickMs);
        this.step(this.tickMs);
      } else {
        this.step(delta);
      }
    }, this.tickMs);
  }

  /** Stop the wall-clock driver (the story can be resumed with start()). */
  stop(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
  }

  /** Go on in the present after a replay used the office. */
  resume(leftovers: ReviewItem[] = []): void {
    this.leftovers = leftovers;
    this.pause(Date.now() - this.clock);
    const now = this.engine.snapshot();
    this.sink?.applySnapshot({ ...now, reviews: [...(now.reviews ?? []), ...leftovers] });
    this.start();
  }

  /** Stop and detach from the sink for good. */
  dispose(): void {
    this.stop();
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.queue = [];
  }

  get isRunning(): boolean {
    return this.interval !== null;
  }

  /** Advance virtual time by `ms`, running every scheduled action and engine tick in order. */
  step(ms: number): void {
    const target = this.clock + Math.max(0, ms);
    while (this.clock < target) {
      const sliceEnd = Math.min(target, this.clock + SLICE_MS);
      for (;;) {
        const next = this.peek();
        if (!next || next.at > sliceEnd) break;
        this.queue.shift();
        if (next.at > this.clock) this.clock = next.at;
        next.run();
      }
      this.clock = sliceEnd;
      this.engine.tick(this.clock);
    }
    if (ms <= 0) {
      // step(0): flush actions due exactly now.
      for (let next = this.peek(); next && next.at <= this.clock; next = this.peek()) {
        this.queue.shift();
        next.run();
      }
    }
  }

  /** Shift the whole story forward without generating events (hidden tab catch-up). */
  private pause(ms: number): void {
    if (ms <= 0) return;
    this.clock += ms;
    for (const s of this.queue) s.at += ms;
  }

  /* ------------------------------ scripting ------------------------------- */

  private peek(): Scheduled | undefined {
    return this.queue[0];
  }

  private schedule = (at: number, run: () => void): void => {
    const item: Scheduled = { at, seq: this.seq++, run };
    // Keep the queue sorted by (at, seq); it is small (tens of items).
    let i = this.queue.length;
    while (i > 0 && (this.queue[i - 1].at > at || (this.queue[i - 1].at === at && this.queue[i - 1].seq > item.seq))) i--;
    this.queue.splice(i, 0, item);
  };

  private range(min: number, max: number): number {
    return min + this.rand() * (max - min);
  }

  private int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  private pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.rand() * items.length) % items.length];
  }

  private emit(p: DemoProfile, kind: NormalizedEvent['kind'], extra: Partial<NormalizedEvent> = {}): void {
    const sub = extra.agentId !== undefined;
    const ev: NormalizedEvent = {
      provider: 'demo',
      kind,
      ts: this.clock,
      sessionId: p.sessionId,
      projectName: p.projectName,
      projectPath: `~/projects/${p.projectName}`,
      simulated: true,
      // Name/role overrides apply to the main agent only; subagents get engine-picked names.
      ...(sub ? {} : { agentName: p.agentName, agentRole: p.agentRole, model: p.model }),
      ...extra,
    };
    this.engine.ingest(ev);
  }

  private bootstrap(): void {
    DEMO_PROFILES.forEach((p, i) => {
      const tl = new Timeline(this.clock + 50 + i * 200, this.schedule);
      tl.do(() => this.emit(p, 'session.start', { reason: 'startup' }));
      tl.wait(this.range(500, 2200)).do(() => this.planCycle(p));
    });
  }

  private toolCall(tl: Timeline, p: DemoProfile, tool: string, agentId?: string, end: Partial<NormalizedEvent> = {}): void {
    const toolUseId = `demo-tool-${++this.toolSeq}`;
    const [min, max] = TOOL_DURATION[tool] ?? [600, 1500];
    tl.do(() => this.emit(p, 'tool.start', { toolName: tool, toolUseId, agentId }));
    tl.wait(this.range(min, max));
    tl.do(() => this.emit(p, 'tool.end', { toolName: tool, toolUseId, agentId, ...this.editedFile(p, tool), ...end }));
  }

  /** The file an Edit/Write call changed (names are fictional, so they are always shown). */
  private editedFile(p: DemoProfile, tool: string): Partial<NormalizedEvent> {
    if (tool !== 'Edit' && tool !== 'Write') return {};
    const n = this.fileSeq.get(p.id) ?? 0;
    this.fileSeq.set(p.id, n + 1);
    const file = p.files[n % p.files.length];
    return { fileKeys: [`${p.projectName}/${file}`], edited: 'code', detail: file };
  }

  /** One full turn for an agent, ending with the scheduling of the next one. */
  private planCycle(p: DemoProfile): void {
    const tl = new Timeline(this.clock, this.schedule);
    const previous = this.lastTask.get(p.id);
    let task = this.pick(p.tasks);
    if (task === previous) task = p.tasks[(p.tasks.indexOf(task) + 1) % p.tasks.length];
    this.lastTask.set(p.id, task);

    tl.do(() => this.emit(p, 'task.created', { detail: task }));
    tl.wait(this.range(200, 600)).do(() => this.emit(p, 'prompt.submit'));

    const steps = this.int(4, 7);
    const permissionAt = this.rand() < 0.5 ? this.int(1, steps - 1) : -1;
    let subagentAt = p.id === 'backend' && this.rand() < 0.75 ? this.int(1, steps - 1) : -1;
    let failureAt = p.id === 'qa' && this.rand() < 0.45 ? this.int(1, steps - 1) : -1;
    if (subagentAt === permissionAt) subagentAt = -1;
    if (failureAt === permissionAt) failureAt = -1;

    for (let i = 0; i < steps; i++) {
      tl.wait(this.range(400, 1500));
      if (i === permissionAt) {
        const tool = this.pick(p.permissionTools);
        if (this.rand() < 0.5) tl.do(() => this.emit(p, 'notification', { notificationType: 'permission_prompt' }));
        else tl.do(() => this.emit(p, 'permission.request', { toolName: tool }));
        tl.wait(this.range(2500, 5500));
        if (this.rand() < 0.15) {
          tl.do(() => this.emit(p, 'permission.denied', { toolName: tool }));
          tl.wait(this.range(600, 1200));
          continue;
        }
        this.toolCall(tl, p, tool);
      } else if (i === subagentAt) {
        this.spawnTeam(tl, p);
      } else if (i === failureAt) {
        const toolUseId = `demo-tool-${++this.toolSeq}`;
        tl.do(() => this.emit(p, 'tool.start', { toolName: 'Bash', toolUseId }));
        tl.wait(this.range(1500, 3000));
        tl.do(() => this.emit(p, 'tool.error', { toolName: 'Bash', toolUseId, errorKind: 'exit_code' }));
        tl.wait(this.range(600, 1400));
        this.toolCall(tl, p, 'Read');
        tl.wait(this.range(300, 900));
        this.toolCall(tl, p, 'Edit');
        tl.wait(this.range(300, 900));
        this.toolCall(tl, p, 'Bash');
      } else {
        this.toolCall(tl, p, this.pick(p.tools));
      }
    }

    // Now and then the tester repeats itself: shows the stuck detector.
    if (p.id === 'qa' && ++this.qaTurns % 3 === 2) {
      for (let i = 0; i < 8; i++) this.toolCall(tl.wait(900), p, 'Bash', undefined, { callKey: 'demo-same-command' });
      this.toolCall(tl.wait(900), p, 'Read', undefined, { callKey: 'demo-something-new' });
    }

    // Most turns end with a test run; the rest show what unproven work looks like.
    const roll = this.rand();
    if (roll < 0.7) {
      tl.wait(this.range(300, 900));
      this.toolCall(tl, p, 'Bash', undefined, { check: { kind: 'test', result: roll < 0.55 ? 'passed' : 'failed' } });
    }

    tl.wait(this.range(400, 1000));
    let rest: number;
    if (this.rand() < 0.07) {
      const errorKind = this.pick(TURN_ERROR_KINDS);
      tl.do(() => this.emit(p, 'turn.error', { errorKind }));
      rest = this.range(5000, 9000);
    } else {
      tl.do(() => this.emit(p, 'task.completed', { detail: task }));
      const ideas = this.rand() < 0.35 ? [this.pick(MAIN_IDEAS)] : undefined;
      tl.wait(150).do(() => this.emit(p, 'turn.stop', { ideas }));
      rest = this.range(7000, 14000);
    }
    tl.wait(rest).do(() => this.planCycle(p));
  }

  /** The agent becomes an orchestrator: it briefs two subagents, talks to them and hears back. */
  private spawnTeam(tl: Timeline, p: DemoProfile): void {
    let end = tl.t;
    for (let n = 0; n < 2; n++) {
      const sub = new Timeline(tl.t + n * 900, this.schedule);
      this.runExplore(sub, p, n === 0);
      end = Math.max(end, sub.t);
    }
    tl.wait(end - tl.t);
  }

  private runExplore(tl: Timeline, p: DemoProfile, talkative: boolean): void {
    // Now and then a helper writes code instead of just looking. It says that tests pass, and
    // only half of the time that is true: shows the handoff check.
    const builds = !talkative && this.subagentSeq % 4 === 1;
    const tests = this.subagentSeq % 8 === 1;
    const agentType = builds ? 'general-purpose' : 'Explore';
    const agentId = `explore-${++this.subagentSeq}`;
    const detail = builds ? 'Add the missing indexes' : this.pick(EXPLORE_TASKS);
    const toolUseId = `demo-tool-${++this.toolSeq}`;
    tl.do(() => this.emit(p, 'tool.start', { toolName: 'Agent', toolUseId, subagentType: agentType, detail }));
    tl.wait(this.range(200, 500)).do(() => this.emit(p, 'subagent.start', { agentId, agentType }));
    const calls = this.int(9, 13);
    for (let i = 0; i < calls; i++) {
      tl.wait(this.range(500, 1300));
      this.toolCall(tl, p, this.pick(['Read', 'Grep', 'Glob', 'Read']), agentId);
      if (talkative && i === 5) {
        tl.do(() => this.emit(p, 'tool.end', { toolName: 'SendMessage', messageTo: agentId, messageText: 'Check the refund flow too, please' }));
      }
    }
    if (builds) this.toolCall(tl.wait(600), p, 'Edit', agentId, { fileKeys: ['demo-api/indexes.sql'], detail: 'indexes.sql' });
    if (builds && tests) this.toolCall(tl.wait(600), p, 'Bash', agentId, { check: { kind: 'test', result: 'passed' } });
    const idea = this.pick(SUBAGENT_IDEAS);
    tl.wait(this.range(400, 900)).do(() => this.emit(p, 'subagent.stop', { agentId, agentType, ideas: [idea], claimsTested: builds || undefined }));
    tl.wait(this.range(200, 500)).do(() => this.emit(p, 'tool.end', { toolName: 'Agent', toolUseId }));
  }
}
