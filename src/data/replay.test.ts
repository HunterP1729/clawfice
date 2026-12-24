// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NormalizedEvent } from '../../shared/protocol.ts';
import { useOfficeStore } from '../state/store.ts';
import { clock } from './clock.ts';
import { DemoSimulator } from './demo.ts';
import { fetchHistory, sanitizeEvent } from './history.ts';
import { activeReplay, demoPlan, momentCaption, openReplay, setReplaySource, startDemoReplay, startReplay } from './replay.ts';
import { AWAY_MS, awaySince, LAST_SEEN_KEY, watchAway } from './replayAway.ts';
import { HOLD_SECONDS, MAX_MOMENTS, planReplay, REPLAY_SECONDS, storyTimeAt, StoryRunner, type ReplayPlan } from './replayPlan.ts';
import { awayStory, awayStoryReviews } from './replayStory.ts';

const T0 = new Date(2026, 5, 12, 9, 0).getTime();
const MIN = 60_000;
const store = () => useOfficeStore.getState();

const ev = (minute: number, sessionId: string, kind: NormalizedEvent['kind'], extra: Partial<NormalizedEvent> = {}): NormalizedEvent => ({
  provider: 'claude-code', kind, ts: T0 + minute * MIN, sessionId, agentName: sessionId, ...extra,
});
const edit = (minute: number, s: string, file = 'f', extra: Partial<NormalizedEvent> = {}) =>
  ev(minute, s, 'tool.end', { toolName: 'Edit', edited: 'code', fileKeys: [file], ...extra });
const test = (minute: number, s: string, result: 'passed' | 'failed' = 'passed') => ev(minute, s, 'tool.end', { toolName: 'Bash', check: { kind: 'test', result } });

beforeEach(() => {
  setReplaySource(null);
  store().clearAll();
  store().updateSettings({ locale: 'en' });
  store().setConnection({ mode: 'live', status: 'open', attempts: 0, providers: [] });
  localStorage.clear();
});

afterEach(() => {
  activeReplay()?.close(false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('replay planner', () => {
  it('has nothing to show when nothing happened', () => {
    expect(planReplay([])).toBeNull();
    expect(planReplay([ev(0, 'a', 'prompt.submit')], T0 + MIN)).toBeNull();
  });

  it('stops at failures and unproven work, not at work that is fine', () => {
    const p = planReplay([
      ev(0, 'good', 'prompt.submit'), edit(1, 'good', 'g'), test(2, 'good'), ev(3, 'good', 'turn.stop'),
      ev(4, 'bad', 'prompt.submit'), edit(5, 'bad', 'b'), ev(6, 'bad', 'turn.stop'),
      ev(7, 'dead', 'prompt.submit'), ev(8, 'dead', 'turn.error', { errorKind: 'rate_limit' }),
      ev(9, 'reader', 'prompt.submit'), ev(10, 'reader', 'turn.stop'),
    ]) as ReplayPlan;
    expect(p.moments.map((m) => [m.kind, m.agentName])).toEqual([['untested', 'bad'], ['error', 'dead']]);
    expect(p.summary).toEqual({ finished: 3, unproven: 1, errors: 1, collisions: 0 });
    expect(momentCaption('en', p.moments[1])).toBe('dead hit a rate limit and stopped.');
  });

  it('uses what happened before the absence only to set the scene', () => {
    const events = [ev(0, 'a', 'prompt.submit'), edit(1, 'a'), ev(2, 'a', 'turn.stop'), ev(60, 'b', 'prompt.submit'), edit(61, 'b', 'x'), ev(62, 'b', 'turn.stop')];
    const p = planReplay(events, T0 + 30 * MIN) as ReplayPlan;
    expect(p.from).toBe(T0 + 60 * MIN);
    expect(p.moments.map((m) => m.agentName)).toEqual(['b']);
    expect(p.summary.finished).toBe(1);
    const runner = new StoryRunner(p);
    runner.advanceTo(p.from);
    expect(runner.engine.getAgent('claude-code:a')).toBeDefined();
  });

  it('keeps the worst few, one per problem, in the order they happened', () => {
    const events: NormalizedEvent[] = [];
    for (let i = 0; i < 12; i++) events.push(ev(i * 5, `u${i}`, 'prompt.submit'), edit(i * 5 + 1, `u${i}`, `f${i}`), ev(i * 5 + 2, `u${i}`, 'turn.stop'));
    events.push(ev(61, 'x', 'prompt.submit'), ev(62, 'x', 'turn.error'), edit(63, 'y', 'same'), edit(64, 'z', 'same'));
    const p = planReplay(events) as ReplayPlan;
    expect(p.moments).toHaveLength(MAX_MOMENTS);
    expect(p.moments.map((m) => m.kind)).toEqual(expect.arrayContaining(['error', 'clash', 'untested']));
    expect(p.moments.map((m) => m.ts)).toEqual(p.moments.map((m) => m.ts).sort((a, b) => a - b));
  });

  it('collapses quiet hours, holds still at moments and stays within its length', () => {
    const p = planReplay([ev(0, 'a', 'prompt.submit'), ev(1, 'a', 'turn.stop'), ev(500, 'b', 'prompt.submit'), edit(501, 'b', 'g'), ev(502, 'b', 'turn.stop')]) as ReplayPlan;
    expect(p.duration).toBeLessThanOrEqual(REPLAY_SECONDS);
    // Over eight quiet hours pass in less than a second.
    const at = (ts: number) => p.knots.find((k) => k.ts >= ts)?.second as number;
    expect(at(T0 + 500 * MIN) - at(T0 + MIN)).toBeLessThan(1);
    const [m] = p.moments;
    expect(storyTimeAt(p, m.second + 0.1)).toBe(m.ts);
    expect(storyTimeAt(p, m.second + HOLD_SECONDS - 0.1)).toBe(m.ts);
    let last = -Infinity;
    for (let s = 0; s <= p.duration; s += 0.05) {
      expect(storyTimeAt(p, s)).toBeGreaterThanOrEqual(last);
      last = storyTimeAt(p, s);
    }
    expect(last).toBe(p.to);
  });

  it('notices an agent that went quiet, between two events', () => {
    const p = planReplay([ev(0, 'a', 'prompt.submit'), ev(1, 'a', 'tool.start', { toolName: 'Bash' }), ev(30, 'b', 'prompt.submit')]) as ReplayPlan;
    expect(p.moments).toMatchObject([{ kind: 'stuck', agentName: 'a' }]);
    expect(p.moments[0].ts).toBeLessThan(T0 + 30 * MIN);
    expect(momentCaption('en', p.moments[0])).toBe('a went quiet in the middle of a task.');
  });

  it('takes events that arrived out of order', () => {
    const p = planReplay([ev(5, 'a', 'prompt.submit'), edit(4, 'a'), ev(6, 'a', 'turn.stop')]) as ReplayPlan;
    expect([...p.at]).toEqual([5, 5, 6].map((m) => T0 + m * MIN));
  });
});

describe('demo story', () => {
  it('has one of everything, the same every time', () => {
    const p = demoPlan(T0);
    expect(p.moments.map((m) => [m.agentName, m.kind])).toEqual([['Kit', 'claim'], ['Juno', 'merge'], ['Remy', 'stuck'], ['Ivy', 'error'], ['Pip', 'untested'], ['Nova', 'failed']]);
    expect(p.duration).toBeCloseTo(REPLAY_SECONDS);
    expect(demoPlan(T0).moments).toEqual(p.moments);
    expect(awayStory(T0).every((e) => e.simulated && e.provider === 'demo' && e.ts <= T0)).toBe(true);
    expect(awayStoryReviews(T0).map((r) => [r.agentName, r.receipt.status]).sort()).toEqual([['Nova', 'failed'], ['Pip', 'untested'], ['Remy', 'verified']]);
  });
});

describe('replay player', () => {
  const shown = () => {
    const { agents, activity, collisions, reviews } = store();
    return { agents: Object.values(agents).sort((a, b) => a.key.localeCompare(b.key)), activity, collisions, reviews };
  };

  it('shows the same office whether it got there by playing or by jumping', () => {
    const s = startDemoReplay({ end: T0, manual: true });
    for (let i = 0; i < 12 * 30; i++) s.advance(1 / 30);
    const played = shown();
    s.seek(29);
    s.seek(s.position - 17);
    expect(s.position).toBeCloseTo(12);
    expect(shown()).toEqual(played);
  });

  it('runs on story time, holds at moments and stops at the end', () => {
    const s = startDemoReplay({ end: T0, manual: true });
    s.play();
    const m = s.plan.moments[0];
    s.seek(m.second + 0.2);
    expect(clock.now()).toBe(m.ts);
    s.advance(1);
    expect(clock.now()).toBe(m.ts);
    expect(store().replay?.moment?.kind).toBe('claim');
    expect(store().cameraCommand).toMatchObject({ type: 'focus', key: m.agentKeys[0] });
    s.nextMoment();
    s.advance(0.95);
    expect(s.current()?.agentName).toBe('Juno');
    s.previousMoment();
    s.advance(0.95);
    expect(s.current()?.agentName).toBe('Kit');
    s.advance(99);
    expect(store().replay).toMatchObject({ playing: false, second: s.plan.duration, moment: null });
    s.play();
    expect(s.position).toBe(0);
  });

  it('puts the source on hold and gives the office back as it was', () => {
    const calls: string[] = [];
    setReplaySource({ mode: 'live', pause: () => calls.push('pause'), resume: () => calls.push('resume') });
    const p = planReplay([ev(0, 'now', 'prompt.submit')]) as ReplayPlan;
    const runner = new StoryRunner(p);
    runner.advanceTo(p.to);
    store().applySnapshot(runner.engine.snapshot());
    store().setFilters({ project: 'shop' });
    const s = startReplay(demoPlan(T0), { manual: true, simulated: true });
    expect(store().filters.project).toBeNull();
    s.seek(15);
    expect(store().agents['claude-code:now']).toBeUndefined();
    s.close();
    expect(calls).toEqual(['pause', 'resume']);
    expect(Object.keys(store().agents)).toEqual(['claude-code:now']);
    expect(store()).toMatchObject({ replay: null, filters: { project: 'shop' } });
    expect(Math.abs(clock.now() - Date.now())).toBeLessThan(1000);
    s.advance(1);
    s.seek(3);
    expect(Object.keys(store().agents)).toEqual(['claude-code:now']);
  });

  it('closes without resuming when its source goes away', () => {
    const resume = vi.fn();
    setReplaySource({ mode: 'live', pause: () => {}, resume });
    startDemoReplay({ end: T0, manual: true });
    setReplaySource(null);
    expect(activeReplay()).toBeNull();
    expect(resume).not.toHaveBeenCalled();
  });

  it('lets the demo go on in the present afterwards, with the story on the review desk', () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const sim = new DemoSimulator({ sink: store() });
    sim.start();
    vi.advanceTimersByTime(5_000);
    sim.stop();
    vi.advanceTimersByTime(60_000);
    sim.resume(awayStoryReviews(T0));
    expect(sim.now).toBe(Date.now());
    vi.advanceTimersByTime(60_000);
    expect(store().reviews.map((r) => r.agentName)).toEqual(expect.arrayContaining(['Nova', 'Pip', 'Remy']));
    expect(Object.values(store().agents).filter((a) => a.kind === 'main')).toHaveLength(3);
    sim.dispose();
  });
});

describe('history from the service', () => {
  const answer = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

  it('drops malformed events and unknown fields', async () => {
    const good = { ...edit(0, 'a'), check: { kind: 'test', result: 'passed' }, projectPath: '/secret', extra: 1 };
    answer(200, { v: 1, since: T0, events: [good, null, { ...good, kind: 'nope' }, { ...good, ts: 'x' }, { ...good, provider: 'evil' }] });
    const r = await fetchHistory();
    expect(r).toMatchObject({ status: 'ok', since: T0 });
    expect(r.status === 'ok' && r.events).toEqual([{ ...edit(0, 'a'), check: { kind: 'test', result: 'passed' } }]);
    expect(sanitizeEvent({ ...good, fileKeys: ['f', 3] })?.fileKeys).toEqual(['f']);
  });

  it('says why there is nothing to replay', async () => {
    setReplaySource({ mode: 'live', pause: () => {}, resume: () => {} });
    for (const [status, body, notice] of [[404, { error: 'not_found' }, 'unsupported'], [502, {}, 'offline'], [200, { v: 1, since: T0, events: [] }, 'empty']] as const) {
      answer(status, body);
      await openReplay();
      expect(store().replayNotice).toBe(notice);
      expect(activeReplay()).toBeNull();
    }
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('down'))));
    await openReplay();
    expect(store().replayNotice).toBe('offline');
  });

  it('shows the card after a long absence, once, and says what is missing', async () => {
    const now = Date.now();
    expect(awaySince(null, now)).toBeNull();
    expect(awaySince(now - AWAY_MS + 1000, now)).toBeNull();
    setReplaySource({ mode: 'live', pause: () => {}, resume: () => {} });
    localStorage.setItem(LAST_SEEN_KEY, String(now - 60 * MIN));
    const at = (m: number) => ({ ...ev(0, 'a', 'turn.error'), ts: now - m * MIN });
    answer(200, { v: 1, since: now - 40 * MIN, events: [{ ...at(30), kind: 'prompt.submit' }, at(20)] });
    const stop = watchAway();
    await vi.waitFor(() => expect(store().away).not.toBeNull());
    expect(store().away).toMatchObject({ from: now - 60 * MIN, missingUntil: now - 40 * MIN, summary: { errors: 1, finished: 0 } });
    expect(Number(localStorage.getItem(LAST_SEEN_KEY))).toBeGreaterThanOrEqual(now);
    stop();
  });
});
