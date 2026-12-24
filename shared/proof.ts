/**
 * ProofLedger — is an agent's finished work backed by tests?
 *
 * Remembers, per agent, which files changed and when each kind of check last ran. The receipt
 * compares the two: a test only counts when it ran after the last code change, in the same
 * git worktree. Work in several worktrees is as good as its least proven part.
 * Pure bookkeeping (no Node/DOM APIs). It reports what was seen, and says "unclear" otherwise.
 */
import type { CheckKind, CheckResult, Receipt, ReceiptStatus } from './protocol.ts';

interface Run {
  kind: CheckKind;
  ts: number;
  result: CheckResult;
  tree: string;
}

interface Work {
  /** Opaque keys of changed files (empty when the provider sends none). */
  files: Set<string>;
  /** Working tree ('' when unknown) -> epoch ms of its latest change to a non-documentation file. */
  edits: Map<string, number | undefined>;
  /** Latest run of each check in each working tree, keyed `kind|tree`. */
  runs: Map<string, Run>;
}

const MAX_FILES = 5_000;
/** Least proven first. */
const WORST: readonly ReceiptStatus[] = ['failed', 'untested', 'stale', 'unclear', 'verified', 'docs-only', 'no-changes'];

export class ProofLedger {
  private work = new Map<string, Work>();

  recordEdit(agentKey: string, ts: number, kind: 'code' | 'docs', fileKeys: readonly string[] = [], tree = ''): void {
    const w = this.get(agentKey);
    const prev = w.edits.get(tree);
    w.edits.set(tree, kind === 'code' ? Math.max(ts, prev ?? 0) : prev);
    for (const k of fileKeys) if (w.files.size < MAX_FILES) w.files.add(k);
  }

  recordCheck(agentKey: string, ts: number, kind: CheckKind, result: CheckResult, tree = ''): void {
    const w = this.get(agentKey);
    const id = `${kind}|${tree}`;
    const prev = w.runs.get(id);
    if (!prev || ts >= prev.ts) w.runs.set(id, { kind, ts, result, tree });
  }

  /** A new turn begins. Work that is still unproven carries over, so it can't be forgotten. */
  startTurn(agentKey: string): void {
    const { status } = this.receipt(agentKey, 0);
    if (status === 'verified' || status === 'no-changes' || status === 'docs-only') this.work.delete(agentKey);
  }

  forget(agentKey: string): void {
    this.work.delete(agentKey);
  }

  clear(): void {
    this.work.clear();
  }

  receipt(agentKey: string, ts: number): Receipt {
    const w = this.work.get(agentKey);
    if (!w) return { status: 'no-changes', ts, checks: [] };
    const newest = new Map<CheckKind, Run>();
    for (const r of w.runs.values()) if (r.ts >= (newest.get(r.kind)?.ts ?? 0)) newest.set(r.kind, r);
    return {
      status: statusOf(w),
      ts,
      files: w.files.size > 0 ? w.files.size : undefined,
      checks: [...newest.values()].map((r) => ({
        kind: r.kind,
        result: r.result,
        ts: r.ts,
        stale: [...w.edits].some(([tree, edit]) => covers(r.tree, tree) && r.ts < (edit ?? 0)),
      })),
    };
  }

  private get(agentKey: string): Work {
    let w = this.work.get(agentKey);
    if (!w) {
      w = { files: new Set(), edits: new Map(), runs: new Map() };
      this.work.set(agentKey, w);
    }
    return w;
  }
}

/** An unknown working tree is never held against anyone. */
function covers(a: string, b: string): boolean {
  return !a || !b || a === b;
}

function statusOf(w: Work): ReceiptStatus {
  const each = [...w.edits].map(([tree, edit]): ReceiptStatus => {
    if (edit === undefined) return 'docs-only';
    let test: Run | undefined;
    for (const r of w.runs.values()) if (r.kind === 'test' && covers(r.tree, tree) && r.ts >= (test?.ts ?? 0)) test = r;
    if (!test) return 'untested';
    if (test.ts < edit) return 'stale';
    return test.result === 'passed' ? 'verified' : test.result;
  });
  return WORST.find((s) => each.includes(s)) ?? 'no-changes';
}
