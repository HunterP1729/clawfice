import type { Handoff, Receipt, ReceiptStatus } from '../../shared/protocol.ts';
import { useT } from '../i18n/index.ts';
import { handoffText, type Tone } from '../office/review/handoffText.ts';
import { useOfficeStore } from '../state/store.ts';
import { formatAgo } from './format.ts';
import { cx } from './ui.tsx';

const TONE: Record<ReceiptStatus, string> = {
  'no-changes': 'text-ink-400',
  'docs-only': 'text-ink-300',
  verified: 'text-state-done',
  failed: 'text-state-error',
  unclear: 'text-state-waiting',
  stale: 'text-state-waiting',
  untested: 'text-state-waiting',
};

const MARK: Record<Receipt['checks'][number]['result'], string> = { passed: '✓', failed: '✗', unclear: '?' };

/** One-line verdict: "Tests passed", "Not tested"... */
export function ReceiptTag({ receipt, className }: { receipt: Receipt; className?: string }) {
  const t = useT();
  return <span className={cx('text-[11px]', TONE[receipt.status], className)}>{t(`receipt.${receipt.status}`)}</span>;
}

/** Verdict plus its evidence, for the detail panel. */
export function ReceiptDetails({ receipt, claim = true }: { receipt: Receipt; claim?: boolean }) {
  const t = useT();
  return (
    <>
      <ReceiptTag receipt={receipt} className="block text-sm" />
      {receipt.files !== undefined && <span className="block text-[11px] text-ink-400">{t('receipt.files', { count: receipt.files })}</span>}
      {receipt.checks.map((c) => (
        <span key={c.kind} className={cx('mr-3 inline-block font-mono text-[11px]', c.stale ? 'text-ink-400' : 'text-ink-200')}>
          {MARK[c.result]} {t(`check.${c.kind}`)}
          {c.stale && ` (${t('receipt.outdated')})`}
        </span>
      ))}
      {claim && receipt.claimed && receipt.status !== 'verified' && <span className="block text-[11px] text-ink-300">{t('receipt.claimed')}</span>}
    </>
  );
}

const HANDOFF_TONE: Record<Tone, string> = { good: 'text-state-done', warn: 'text-state-waiting', bad: 'text-state-error', plain: 'text-ink-300' };

/** Work a lead got back from its subagents, and what was seen to back it up. */
export function HandoffList({ handoffs, now }: { handoffs: readonly Handoff[]; now: number }) {
  const t = useT();
  const agents = useOfficeStore((s) => s.agents);
  const select = useOfficeStore((s) => s.select);
  return (
    <ul className="space-y-1.5">
      {handoffs.map((h) => {
        const { key, tone } = handoffText(h.receipt);
        return (
          <li key={h.fromKey} className="border-l-2 pl-2 text-xs" style={{ borderLeftColor: h.color }}>
            <span className="flex items-baseline gap-2">
              {agents[h.fromKey] ? (
                <button type="button" onClick={() => select(h.fromKey)} className="truncate text-ink-100 hover:underline">
                  {h.fromName}
                </button>
              ) : (
                <span className="truncate text-ink-300">{h.fromName}</span>
              )}
              <span className="ml-auto shrink-0 font-mono text-[11px] text-ink-400">{formatAgo(t, h.ts, now)}</span>
            </span>
            <span className={cx('block text-[11px]', HANDOFF_TONE[tone])}>{t(key)}</span>
          </li>
        );
      })}
    </ul>
  );
}
