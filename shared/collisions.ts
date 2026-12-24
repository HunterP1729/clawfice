/**
 * CollisionTracker — which agents changed the same file recently.
 *
 * Pure bookkeeping (no Node/DOM APIs, time is passed in). Files are identified only by an
 * opaque key: the tracker never knows a path.
 *
 * Rules:
 *  - only COMPLETED writes count (a denied or failed edit changed nothing);
 *  - a parent and its own subagent never collide with each other: that is delegation.
 *    Two sibling subagents, or two sessions, do;
 *  - a write is forgotten after `windowMs`, or when its agent leaves.
 */
import type { Collision } from './protocol.ts';

interface FileRecord {
  fileName?: string;
  projectName?: string;
  /** agent key -> epoch ms of its latest write. */
  writers: Map<string, number>;
  /** Present while the file is contested; keeps the id stable while agents join or leave. */
  active?: { id: string; since: number };
}

/** Oldest files are dropped past this many (a long session can touch thousands). */
const MAX_FILES = 2_000;

export interface FileWrite {
  agentKey: string;
  fileKey: string;
  ts: number;
  fileName?: string;
  projectName?: string;
}

export class CollisionTracker {
  private files = new Map<string, FileRecord>();
  private seq = 0;
  private readonly windowMs: number;
  /** Key of an agent's parent, or undefined for main agents. */
  private readonly parentOf: (agentKey: string) => string | undefined;

  constructor(windowMs: number, parentOf: (agentKey: string) => string | undefined) {
    this.windowMs = windowMs;
    this.parentOf = parentOf;
  }

  /** Record a completed write. Returns the other agents when this write newly puts its agent in a collision. */
  record(w: FileWrite, now: number): string[] {
    this.prune(now);
    if (now - w.ts >= this.windowMs) return [];
    const rec: FileRecord = this.files.get(w.fileKey) ?? { writers: new Map() };
    // Re-insert so Map order is least recently written first.
    this.files.delete(w.fileKey);
    this.files.set(w.fileKey, rec);
    if (this.files.size > MAX_FILES) this.files.delete(this.files.keys().next().value as string);

    const wasIn = this.contested(rec).includes(w.agentKey);
    rec.writers.set(w.agentKey, Math.max(w.ts, rec.writers.get(w.agentKey) ?? 0));
    if (w.fileName) rec.fileName = w.fileName;
    if (w.projectName) rec.projectName = w.projectName;
    this.refresh(rec, w.ts);

    if (wasIn) return [];
    return [...rec.writers.keys()].filter((k) => this.clash(k, w.agentKey));
  }

  /** The agent finished or left: its writes no longer collide with anyone. */
  release(agentKey: string): void {
    for (const [key, rec] of this.files) {
      if (rec.writers.delete(agentKey)) this.settle(key, rec);
    }
  }

  prune(now: number): void {
    for (const [key, rec] of this.files) {
      let changed = false;
      for (const [agent, ts] of rec.writers) {
        if (now - ts >= this.windowMs) {
          rec.writers.delete(agent);
          changed = true;
        }
      }
      if (changed) this.settle(key, rec);
    }
  }

  clear(): void {
    this.files.clear();
  }

  /** Current collisions, newest first. */
  list(): Collision[] {
    const out: Collision[] = [];
    for (const rec of this.files.values()) {
      if (!rec.active) continue;
      const agentKeys = this.contested(rec);
      out.push({
        id: rec.active.id,
        agentKeys,
        since: rec.active.since,
        lastAt: Math.max(...agentKeys.map((k) => rec.writers.get(k) ?? 0)),
        fileName: rec.fileName,
        projectName: rec.projectName,
      });
    }
    return out.sort((a, b) => b.since - a.since || a.id.localeCompare(b.id));
  }

  /* ------------------------------------------------------------------------ */

  private clash(a: string, b: string): boolean {
    return a !== b && this.parentOf(a) !== b && this.parentOf(b) !== a;
  }

  private contested(rec: FileRecord): string[] {
    const keys = [...rec.writers.keys()];
    return keys.filter((a) => keys.some((b) => this.clash(a, b)));
  }

  private refresh(rec: FileRecord, ts: number): void {
    if (this.contested(rec).length < 2) rec.active = undefined;
    else rec.active ??= { id: `col-${++this.seq}`, since: ts };
  }

  private settle(key: string, rec: FileRecord): void {
    if (rec.writers.size === 0) this.files.delete(key);
    else this.refresh(rec, 0);
  }
}
