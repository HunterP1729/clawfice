/** What was seen behind a handoff, in words. Facts only: the agent may have tested out of sight. */
import { handoffVerdict } from '../../../shared/handoff.ts';
import type { Receipt } from '../../../shared/protocol.ts';

export type Tone = 'good' | 'warn' | 'bad' | 'plain';

export function handoffText(r: Receipt): { key: string; tone: Tone } {
  switch (handoffVerdict(r)) {
    case 'backed':
      return { key: 'receipt.verified', tone: 'good' };
    case 'nothing':
      return { key: `receipt.${r.status}`, tone: 'plain' };
    case 'unproven':
      return { key: `receipt.${r.status}`, tone: r.status === 'failed' ? 'bad' : 'warn' };
    case 'contradicted': {
      const test = r.checks.find((c) => c.kind === 'test');
      if (test?.result === 'failed') return { key: 'handoff.claim.failed', tone: 'bad' };
      if (test?.stale) return { key: 'handoff.claim.stale', tone: 'bad' };
      if (test?.result === 'unclear') return { key: 'handoff.claim.unclear', tone: 'warn' };
      return { key: 'handoff.claim.none', tone: 'bad' };
    }
  }
}
