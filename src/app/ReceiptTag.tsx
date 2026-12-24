import type { Receipt, ReceiptStatus } from '../../shared/protocol.ts';
import { useT } from '../i18n/index.ts';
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
export function ReceiptDetails({ receipt }: { receipt: Receipt }) {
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
    </>
  );
}
