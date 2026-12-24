import type { ReviewItem } from '../../../shared/protocol.ts';
import { riskOf, type RiskLevel } from '../../../shared/review.ts';

/** More than this and the pile stops growing; the number on the desk goes on counting. */
export const MAX_FOLDERS = 8;

/** The pile from the bottom up: only the riskiest fit, the very riskiest on top. */
export function folderLevels(open: readonly ReviewItem[]): RiskLevel[] {
  return open.slice(0, MAX_FOLDERS).map((r) => riskOf(r).level).reverse();
}
