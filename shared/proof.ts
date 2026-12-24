/**
 * ProofLedger — is an agent's finished work backed by tests?
 *
 * Remembers, per agent, which files changed and when each kind of check last ran. The receipt
 * compares the two: a test only counts when it ran after the last code change.
 * Pure bookkeeping (no Node/DOM APIs). It reports what was seen, and says "unclear" otherwise.
 */
import type { CheckKind, CheckResult, Receipt } from './protocol.ts';

interface Work {
  /** Opaque keys of changed files (empty when the provider sends none). */
  files: Set<string>;
  edited: boolean;
  /** Epoch ms of the latest change to a non-documentation file. */
  lastCodeEdit?: number;
  checks: Map<CheckKind, { ts: number; result: CheckResult }>;
}

const MAX_FILES = 5_000;

export class ProofLedger {
  private work = new Map<string, Work>();

  recordEdit(agentKey: string, ts: number, kind: 'code' | 'docs', fileKeys: readonly string[] = []): void {
    const w = this.get(agentKey);
    w.edited = true;
    if (kind === 'code') w.lastCodeEdit = Math.max(ts, w.lastCodeEdit ?? 0);
    for (const k of fileKeys) if (w.files.size < MAX_FILES) w.files.add(k);
  }

  recordCheck(agentKey: string, ts: number, kind: CheckKind, result: CheckResult): void {
    const w = this.get(agentKey);
    const prev = w.checks.get(kind);
    if (!prev || ts >= prev.ts) w.checks.set(kind, { ts, result });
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
    const edit = w.lastCodeEdit ?? 0;
    return {
      status: statusOf(w),
      ts,
      files: w.files.size > 0 ? w.files.size : undefined,
      checks: [...w.checks].map(([kind, c]) => ({ kind, result: c.result, ts: c.ts, stale: c.ts < edit })),
    };
  }

  private get(agentKey: string): Work {
    let w = this.work.get(agentKey);
    if (!w) {
      w = { files: new Set(), edited: false, checks: new Map() };
      this.work.set(agentKey, w);
    }
    return w;
  }
}

function statusOf(w: Work): Receipt['status'] {
  if (!w.edited) return 'no-changes';
  if (w.lastCodeEdit === undefined) return 'docs-only';
  const test = w.checks.get('test');
  if (!test) return 'untested';
  if (test.ts < w.lastCodeEdit) return 'stale';
  return test.result === 'passed' ? 'verified' : test.result;
}
