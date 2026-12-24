/** Can the lead rely on what a subagent handed over? Pure: judged from the receipt alone. */
import type { Receipt } from './protocol.ts';

/**
 *  - backed:       tests passed after its last code change, or it only ran tests and they passed
 *  - contradicted: it said that tests pass, but no passing run backs that up
 *  - unproven:     code changed without a passing test after it
 *  - nothing:      it changed no code and claimed nothing (research, docs)
 */
export type HandoffVerdict = 'backed' | 'contradicted' | 'unproven' | 'nothing';

export function handoffVerdict(r: Receipt): HandoffVerdict {
  if (r.status === 'verified') return 'backed';
  const ranTests = r.checks.some((c) => c.kind === 'test' && c.result === 'passed' && !c.stale);
  const changedCode = r.status !== 'no-changes' && r.status !== 'docs-only';
  if (r.claimed) return ranTests && !changedCode ? 'backed' : 'contradicted';
  return changedCode ? 'unproven' : 'nothing';
}

/** The lead should check this before relying on it. */
export function isUnbacked(r: Receipt): boolean {
  const v = handoffVerdict(r);
  return v === 'unproven' || v === 'contradicted';
}
