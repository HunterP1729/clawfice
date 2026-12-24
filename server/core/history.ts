/**
 * Recent events, kept so the browser can replay what happened while nobody was watching.
 *
 * In memory only: nothing is written to disk and a restart forgets everything. Holds the same
 * privacy-safe events the engine gets, minus the project path, which a replay does not need.
 */
import type { OfficeEngine } from '../../shared/engine.ts';
import type { NormalizedEvent } from '../../shared/protocol.ts';

export const HISTORY_MAX_EVENTS = 10_000;
export const HISTORY_MAX_AGE_MS = 24 * 60 * 60_000;

export interface HistoryResponse {
  v: 1;
  /** Epoch ms: nothing before this is known (service start, or older events were dropped). */
  since: number;
  serverTime: number;
  /** In the order the engine got them. */
  events: NormalizedEvent[];
}

export class EventHistory {
  private events: NormalizedEvent[] = [];
  private since: number;
  private readonly now: () => number;
  private readonly max: number;

  constructor(now: () => number = () => Date.now(), max = HISTORY_MAX_EVENTS) {
    this.now = now;
    this.max = max;
    this.since = now();
  }

  /** Call after the engine ingested the event, so the agent already has its name. */
  record(ev: NormalizedEvent, engine: OfficeEngine): void {
    const { projectPath: _projectPath, ...kept } = ev;
    const main = `${ev.provider}:${ev.sessionId}`;
    const agent = engine.getAgent(ev.agentId ? `${main}:${ev.agentId}` : main);
    // Unknown agent: the engine ignored the event.
    if (!agent) return;
    // Names depend on who was in the office at the time, so the replay cannot work them out again.
    this.events.push({ ...kept, projectName: ev.projectName ?? agent.projectName, agentName: agent.name });
    // Trimmed in chunks: copying the array on every event would be slow.
    if (this.events.length > this.max * 1.1) this.trim();
  }

  read(): HistoryResponse {
    this.trim();
    return { v: 1, since: this.since, serverTime: this.now(), events: this.events };
  }

  private trim(): void {
    const oldest = this.now() - HISTORY_MAX_AGE_MS;
    let drop = Math.max(0, this.events.length - this.max);
    while (drop < this.events.length && this.events[drop].ts < oldest) drop++;
    if (drop === 0) return;
    this.since = Math.max(this.since, this.events[drop - 1].ts);
    this.events = this.events.slice(drop);
  }
}
