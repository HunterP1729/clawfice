/** "While you were away": what happened, with a button to watch it. Also says why a replay is not possible. */
import { openReplay } from '../data/replay.ts';
import { useLocale, useT } from '../i18n/index.ts';
import { useOfficeStore } from '../state/store.ts';
import { IconClose } from './icons.tsx';
import { IconReplay, storyClock } from './ReplayBar.tsx';
import { cx, Tag } from './ui.tsx';

export function ReplayAwayCard() {
  const t = useT();
  const locale = useLocale();
  const away = useOfficeStore((s) => s.away);
  const notice = useOfficeStore((s) => s.replayNotice);
  const replaying = useOfficeStore((s) => s.replay !== null);
  if (replaying || (!away && !notice)) return null;

  const close = () => {
    const st = useOfficeStore.getState();
    st.setAway(null);
    st.setReplayNotice(null);
  };
  const title = notice ? t('replay.notice.title') : t('replay.away.title');

  return (
    <section
      aria-label={title}
      data-replay="card"
      className="absolute top-3 left-1/2 z-20 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 rounded-xl border border-ink-600 bg-ink-900/95 p-4 shadow-2xl shadow-black/70"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 role="status" className="text-lg leading-tight font-semibold text-ink-100">
          {title}
          {away && !notice && <span className="ml-2 font-mono text-xs font-normal text-ink-300">{t('replay.away.since', { time: storyClock(locale, away.from) })}</span>}
        </h2>
        <button type="button" onClick={close} aria-label={t('replay.away.dismiss')} title={t('replay.away.dismiss')} className="-mt-1 -mr-1 rounded p-1 text-ink-300 hover:text-ink-100">
          <IconClose size={16} />
        </button>
      </div>

      {notice ? (
        <p className="mt-1.5 text-sm text-ink-200">{t(`replay.notice.${notice}`)}</p>
      ) : (
        away && (
          <>
            {away.simulated && <Tag tone="demo" className="mt-1.5">{t('replay.simulated')}</Tag>}
            <dl className="mt-3 grid grid-cols-4 gap-2">
              <Count label={t('replay.away.finished')} n={away.summary.finished} tone="text-brand" />
              <Count label={t('replay.away.unproven')} n={away.summary.unproven} tone="text-state-waiting" />
              <Count label={t('replay.away.errors')} n={away.summary.errors} tone="text-state-error" />
              <Count label={t('replay.away.collisions')} n={away.summary.collisions} tone="text-state-error" />
            </dl>
            {away.missingUntil !== undefined && (
              <p className="mt-3 text-xs text-ink-300">{t('replay.away.missing', { time: storyClock(locale, away.missingUntil) })}</p>
            )}
            <button
              type="button"
              onClick={() => void openReplay(away.from)}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-md bg-brand px-3 py-2.5 text-sm font-semibold text-ink-950 hover:bg-brand-300"
            >
              <IconReplay />
              {t('replay.away.watch')}
            </button>
          </>
        )
      )}
    </section>
  );
}

function Count({ label, n, tone }: { label: string; n: number; tone: string }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-xs leading-tight text-ink-300">{label}</dt>
      <dd className={cx('text-3xl leading-none font-semibold tabular-nums', n > 0 ? tone : 'text-ink-400')}>{n}</dd>
    </div>
  );
}
