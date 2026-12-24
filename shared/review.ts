/** Review desk: which finished work to look at first. Pure, so the list and the 3D desk agree. */
import type { ReceiptStatus, ReviewItem } from './protocol.ts';

export type RiskLevel = 'high' | 'medium' | 'low';
export type RiskReason = 'failed' | 'untested' | 'stale' | 'unclear' | 'claim' | 'clash' | 'merge' | 'files' | 'handoff';
export const RISK_REASONS: readonly RiskReason[] = ['failed', 'untested', 'stale', 'unclear', 'claim', 'clash', 'merge', 'files', 'handoff'];

export interface Risk {
  score: number;
  level: RiskLevel;
  /** Most important first. */
  reasons: RiskReason[];
}

const STATUS: Partial<Record<ReceiptStatus, number>> = { failed: 50, untested: 40, stale: 35, unclear: 25 };
/** From this many files on, the size alone is worth a mention. */
const MANY_FILES = 10;

export function riskOf(r: ReviewItem): Risk {
  const parts: [RiskReason, number][] = [];
  const { status, claimed, files = 0 } = r.receipt;
  const proof = STATUS[status];
  if (proof) parts.push([status as RiskReason, proof]);
  if (proof && claimed) parts.push(['claim', 15]);
  if (r.clashes.some((c) => !c.merge)) parts.push(['clash', 30]);
  if (r.clashes.some((c) => c.merge)) parts.push(['merge', 20]);
  if (r.unbacked > 0) parts.push(['handoff', 10]);
  const size = Math.min(20, files);
  if (files >= MANY_FILES) parts.push(['files', size]);
  const score = parts.reduce((sum, [, n]) => sum + n, files >= MANY_FILES ? 0 : size);
  return {
    score,
    level: score >= 50 ? 'high' : score >= 20 ? 'medium' : 'low',
    reasons: parts.sort((a, b) => b[1] - a[1]).map(([reason]) => reason),
  };
}

/** Riskiest first; equal risk, oldest first, so nothing waits forever. */
export function byRisk(items: readonly ReviewItem[]): ReviewItem[] {
  return [...items].sort((a, b) => riskOf(b).score - riskOf(a).score || a.ts - b.ts || a.id.localeCompare(b.id));
}
