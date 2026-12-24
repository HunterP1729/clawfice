/**
 * CollisionTracker — which agents changed the same file recently.
 *
 * Pure bookkeeping (no Node/DOM APIs, time is passed in). Files and git worktrees are identified
 * only by opaque keys: the tracker never knows a path.
 *
 * Rules:
 *  - only COMPLETED writes count (a denied or failed edit changed nothing);
 *  - in one working tree, agents overwrite each other. A parent and its own subagent never
 *    collide there: that is delegation. Two sibling subagents, or two sessions, do;
 *  - in two worktrees of a repository nothing is overwritten, but both changes must be merged.
 *    That is a merge risk, also between a parent and its subagent, and it outlives the agent;
 *  - a write is forgotten after `windowMs` (`mergeMs` for merge risks), or, in one working tree,
 *    when its agent leaves.
 */
import type { Collision } from './protocol.ts';

interface Writer {
  ts: number;
  name?: string;
  tree?: string;
  /** Its agent left: it only counts against changes in other worktrees. */
  left?: boolean;
}

interface FileRecord {
  fileName?: string;
  projectName?: string;
  writers: Map<string, Writer>;
  /** Present while the file is contested; keeps the id stable while agents join or leave. */
  active?: { id: string; since: number };
}

/** Oldest files are dropped past this many (a long session can touch thousands). */
const MAX_FILES = 2_000;

export interface FileWrite {
  agentKey: string;
  agentName?: string;
  fileKey: string;
  treeKey?: string;
  ts: number;
  fileName?: string;
  projectName?: string;
}

type Clash = 'overwrite' | 'merge' | null;

export class CollisionTracker {
  private files = new Map<string, FileRecord>();
  private seq = 0;
  private readonly windowMs: number;
  private readonly mergeMs: number;
  /** Key of an agent's parent, or undefined for main agents. */
  private readonly parentOf: (agentKey: string) => string | undefined;

  constructor(windowMs: number, mergeMs: number, parentOf: (agentKey: string) => string | undefined) {
    this.windowMs = windowMs;
    this.mergeMs = Math.max(windowMs, mergeMs);
    this.parentOf = parentOf;
  }

  /** Record a completed write. Returns the names of the others when it newly puts its agent in a collision. */
  record(w: FileWrite, now: number): { others: string[]; merge: boolean } {
    const none = { others: [], merge: false };
    this.prune(now);
    if (now - w.ts >= (w.treeKey ? this.mergeMs : this.windowMs)) return none;
    const rec: FileRecord = this.files.get(w.fileKey) ?? { writers: new Map() };
    // Re-insert so Map order is least recently written first.
    this.files.delete(w.fileKey);
    this.files.set(w.fileKey, rec);
    if (this.files.size > MAX_FILES) this.files.delete(this.files.keys().next().value as string);

    const before = this.against(rec, w.agentKey, now);
    const ts = Math.max(w.ts, rec.writers.get(w.agentKey)?.ts ?? 0);
    rec.writers.set(w.agentKey, { ts, name: w.agentName, tree: w.treeKey });
    if (w.fileName) rec.fileName = w.fileName;
    if (w.projectName) rec.projectName = w.projectName;
    this.refresh(rec, w.ts, now);

    const after = this.against(rec, w.agentKey, now);
    for (const kind of ['overwrite', 'merge'] as const) {
      const hits = after.filter((x) => x.kind === kind);
      if (hits.length === 0) continue;
      // Reported already, as this kind or as the more urgent one.
      if (before.some((x) => x.kind === kind || x.kind === 'overwrite')) return none;
      return { others: hits.map((x) => rec.writers.get(x.key)?.name ?? '?'), merge: kind === 'merge' };
    }
    return none;
  }

  /** The agent finished or left. Its changes in a worktree still have to be merged. */
  release(agentKey: string, now: number): void {
    for (const [key, rec] of this.files) {
      const w = rec.writers.get(agentKey);
      if (!w) continue;
      if (w.tree) w.left = true;
      else rec.writers.delete(agentKey);
      this.settle(key, rec, now);
    }
  }

  prune(now: number): void {
    for (const [key, rec] of this.files) {
      for (const [agent, w] of rec.writers) if (now - w.ts >= (w.tree ? this.mergeMs : this.windowMs)) rec.writers.delete(agent);
      this.settle(key, rec, now);
    }
  }

  clear(): void {
    this.files.clear();
  }

  /** Current collisions, newest first. */
  list(now: number): Collision[] {
    const out: Collision[] = [];
    for (const rec of this.files.values()) {
      if (!rec.active) continue;
      const { keys, merge } = this.contested(rec, now);
      if (keys.length < 2) continue;
      const writers = keys.map((k) => rec.writers.get(k) as Writer);
      out.push({
        id: rec.active.id,
        agentKeys: keys,
        agentNames: writers.every((w) => w.name) ? writers.map((w) => w.name as string) : undefined,
        merge: merge || undefined,
        since: rec.active.since,
        lastAt: Math.max(...writers.map((w) => w.ts)),
        fileName: rec.fileName,
        projectName: rec.projectName,
      });
    }
    return out.sort((a, b) => b.since - a.since || a.id.localeCompare(b.id));
  }

  /* ------------------------------------------------------------------------ */

  private clash(rec: FileRecord, a: string, b: string, now: number): Clash {
    const x = rec.writers.get(a);
    const y = rec.writers.get(b);
    if (a === b || !x || !y) return null;
    if (x.tree && y.tree && x.tree !== y.tree) return 'merge';
    if (x.left || y.left || now - Math.min(x.ts, y.ts) >= this.windowMs) return null;
    return this.parentOf(a) !== b && this.parentOf(b) !== a ? 'overwrite' : null;
  }

  private against(rec: FileRecord, key: string, now: number): { key: string; kind: Clash }[] {
    return [...rec.writers.keys()].map((k) => ({ key: k, kind: this.clash(rec, k, key, now) })).filter((x) => x.kind !== null);
  }

  /** Agents in a clash. Overwriting each other now is more urgent than any merge risk. */
  private contested(rec: FileRecord, now: number): { keys: string[]; merge: boolean } {
    const all = [...rec.writers.keys()];
    const inKind = (kind: Clash) => all.filter((a) => all.some((b) => this.clash(rec, a, b, now) === kind));
    const overwrite = inKind('overwrite');
    if (overwrite.length > 1) return { keys: overwrite, merge: false };
    return { keys: inKind('merge'), merge: true };
  }

  private refresh(rec: FileRecord, ts: number, now: number): void {
    if (this.contested(rec, now).keys.length < 2) rec.active = undefined;
    else rec.active ??= { id: `col-${++this.seq}`, since: ts };
  }

  private settle(key: string, rec: FileRecord, now: number): void {
    if (rec.writers.size === 0) this.files.delete(key);
    else this.refresh(rec, now, now);
  }
}
