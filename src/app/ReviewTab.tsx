import { useEffect, useRef, useState } from 'react';
import type { ReviewItem } from '../../shared/protocol.ts';
import { riskOf, type RiskLevel } from '../../shared/review.ts';
import { useT } from '../i18n/index.ts';
import { useReviewed, useReviewLists } from '../state/reviewed.ts';
import { useMole } from '../state/mole.ts';
import { useOfficeStore } from '../state/store.ts';
import { formatAgo, formatClock } from './format.ts';
import { useNow } from './hooks.ts';
import { MoleResults } from './MoleSettings.tsx';
import { ReceiptDetails } from './ReceiptTag.tsx';
import { cx, Tag } from './ui.tsx';

const LEVEL: Record<RiskLevel, { border: string; text: string }> = {
  high: { border: 'border-l-state-error', text: 'text-state-error' },
  medium: { border: 'border-l-state-waiting', text: 'text-state-waiting' },
  low: { border: 'border-l-state-done', text: 'text-state-done' },
};
/** The receipt line already says these. */
const SAID_BY_RECEIPT = new Set(['failed', 'untested', 'stale', 'unclear']);

/** Finished work waiting for a human, riskiest first. */
export function ReviewTab({ onPicked }: { onPicked?: () => void }) {
  const t = useT();
  const now = useNow(5000);
  const { open, done } = useReviewLists();
  const total = useOfficeStore((s) => s.reviews.length);
  const mark = useReviewed((s) => s.mark);
  const unmark = useReviewed((s) => s.unmark);
  const demo = useOfficeStore((s) => s.connection.mode === 'demo' && s.replay === null);
  // Nothing of the Mole shows until it is switched on in the settings.
  const mole = useMole((s) => s.enabled) && demo;
  const [showDone, setShowDone] = useState(false);
  const [last, setLast] = useState<ReviewItem | null>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const justMarked = last && done.some((r) => r.id === last.id) ? last : null;

  // The button that was pressed is gone: keep keyboard users in the list.
  useEffect(() => {
    if (last) undo.current?.focus({ preventScroll: true });
  }, [last]);

  return (
    <div>
      {mole && <MoleResults />}
      <div role="status">
        {justMarked && (
          <p className="flex items-center gap-2 border-b border-ink-700 bg-ink-850 px-3 py-2 text-xs text-ink-200">
            <span className="min-w-0 flex-1">{t('review.marked', { name: justMarked.agentName })}</span>
            <button ref={undo} type="button" className="shrink-0 text-brand hover:underline" onClick={() => unmark(justMarked.id)}>
              {t('review.undo')}
            </button>
          </p>
        )}
      </div>
      {open.length > 0 ? (
        <ol className="divide-y divide-ink-800" aria-label={t('review.list')}>
          {open.map((r) => (
            <Item
              key={r.id}
              item={r}
              now={now}
              onPicked={onPicked}
              onRead={
                mole
                  ? () => {
                      useMole.getState().open(r);
                      onPicked?.();
                    }
                  : undefined
              }
              action={t('review.mark')}
              actionLabel={t('review.mark.label', { name: r.agentName })}
              onAction={() => {
                mark(r);
                setLast(r);
              }}
            />
          ))}
        </ol>
      ) : (
        <div className="space-y-2 p-4 text-sm text-ink-300">
          <p>{done.length > 0 ? t('review.allDone') : total > 0 ? t('review.noMatch') : t('review.empty')}</p>
          {total === 0 && <p className="text-xs text-ink-400">{t('review.empty.hint')}</p>}
        </div>
      )}
      {done.length > 0 && (
        <div className="border-t border-ink-700">
          <button
            type="button"
            aria-expanded={showDone}
            onClick={() => setShowDone(!showDone)}
            className="w-full px-3 py-2 text-left text-xs text-ink-300 hover:text-ink-100"
          >
            {showDone ? t('review.hideDone', { count: done.length }) : t('review.showDone', { count: done.length })}
          </button>
          {showDone && (
            <ol className="divide-y divide-ink-800 border-t border-ink-800" aria-label={t('review.mark')}>
              {done.map((r) => (
                <Item
                  key={r.id}
                  item={r}
                  now={now}
                  onPicked={onPicked}
                  action={t('review.reopen')}
                  actionLabel={t('review.reopen.label', { name: r.agentName })}
                  onAction={() => unmark(r.id)}
                />
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}

interface ItemProps {
  item: ReviewItem;
  now: number;
  onPicked?: () => void;
  /** Open the change itself, where there is one to show. */
  onRead?: () => void;
  action: string;
  actionLabel: string;
  onAction: () => void;
}

function Item({ item, now, onPicked, onRead, action, actionLabel, onAction }: ItemProps) {
  const t = useT();
  const here = useOfficeStore((s) => !!s.agents[item.agentKey]);
  const risk = riskOf(item);
  const reasons = risk.reasons.filter((r) => !SAID_BY_RECEIPT.has(r));
  const show = () => {
    const s = useOfficeStore.getState();
    // A follow on someone else would pull the camera back.
    if (s.followKey && s.followKey !== item.agentKey) s.follow(null);
    s.select(item.agentKey);
    s.focus(item.agentKey);
    onPicked?.();
  };

  return (
    <li className={cx('border-l-2 px-3 py-2.5', LEVEL[risk.level].border)}>
      <p className="flex items-baseline gap-2">
        {here ? (
          <button
            type="button"
            onClick={show}
            title={t('review.show', { name: item.agentName })}
            className="truncate text-sm font-medium hover:underline"
            style={{ color: item.color }}
          >
            {item.agentName}
          </button>
        ) : (
          <span className="truncate text-sm font-medium" style={{ color: item.color }}>
            {item.agentName}
          </span>
        )}
        {item.projectName && <span className="min-w-0 truncate font-mono text-[11px] text-ink-300">{item.projectName}</span>}
        {item.simulated && <Tag tone="demo">{t('app.activity.simulated')}</Tag>}
        <time className="ml-auto shrink-0 font-mono text-[11px] text-ink-400" dateTime={new Date(item.ts).toISOString()} title={formatClock(item.ts)}>
          {formatAgo(t, item.ts, now)}
        </time>
      </p>
      <p className={cx('mt-0.5 text-[11px] font-medium', LEVEL[risk.level].text)}>{t(`review.risk.${risk.level}`)}</p>
      <div className="mt-1">
        <ReceiptDetails receipt={item.receipt} claim={false} />
      </div>
      {reasons.length > 0 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-200">
          {reasons.map((r) => (
            <li key={r}>{t(`review.reason.${r}`, { count: item.unbacked })}</li>
          ))}
        </ul>
      )}
      {item.clashes.map((c) => (
        <p key={c.id} className="mt-1 font-mono text-[11px] break-words text-ink-300">
          {t('review.clash.by', { file: c.fileName ?? t('review.clash.file'), names: c.others.join(', ') || '?' })}
        </p>
      ))}
      <div className="mt-2 flex gap-2">
        {onRead && (
          <button
            type="button"
            onClick={onRead}
            aria-label={t('reader.open.label', { name: item.agentName })}
            className="rounded bg-brand px-2 py-1 text-xs font-medium text-ink-950 hover:bg-brand-300"
          >
            {t('reader.open')}
          </button>
        )}
        <button
          type="button"
          onClick={onAction}
          aria-label={actionLabel}
          className="rounded border border-ink-600 px-2 py-1 text-xs text-ink-200 hover:border-ink-400 hover:text-ink-100"
        >
          {action}
        </button>
      </div>
    </li>
  );
}
