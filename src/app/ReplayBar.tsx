/**
 * Controls and captions of a running replay, plus its button and tag in the top bar.
 * Amber everywhere: what is on screen is the past, and must never look live.
 */
import { useEffect, type SVGProps } from 'react';
import { activeReplay, momentCaption, openReplay } from '../data/replay.ts';
import { useLocale, useT } from '../i18n/index.ts';
import { useOfficeStore, type Locale, type ReplayState } from '../state/store.ts';
import { isTypingTarget } from './hooks.ts';
import { IconClose, IconPlay } from './icons.tsx';
import { cx, IconButton } from './ui.tsx';

/** Seconds the arrow keys move. */
const NUDGE = 2;

/** "2h 33m" */
function span(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  return [min >= 60 && `${Math.floor(min / 60)}h`, min % 60 > 0 && `${min % 60}m`].filter(Boolean).join(' ');
}

/** Hour and minute of the replayed time. */
export function storyClock(locale: Locale, ts: number): string {
  return new Date(ts).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function ReplayBar() {
  const replay = useOfficeStore((s) => s.replay);
  // The detail panel is a bottom sheet on phones and covers the right side on tablets.
  const panelOpen = useOfficeStore((s) => !!s.selectedKey && !!s.agents[s.selectedKey]);
  useReplayKeys(replay !== null);
  if (!replay) return null;
  return (
    <>
      <div className="pointer-events-none absolute inset-0 z-10 border-2 border-state-waiting/50" aria-hidden="true" />
      <ReplayStamp replay={replay} />
      <Panel replay={replay} className={panelOpen ? 'max-sm:hidden sm:right-[340px] xl:right-0' : ''} />
    </>
  );
}

/** "REPLAY 10:42 · not live", large enough to be seen in a screenshot. */
function ReplayStamp({ replay }: { replay: ReplayState }) {
  const t = useT();
  const locale = useLocale();
  return (
    <div className="pointer-events-none absolute top-3 left-3 z-20 rounded-md border border-state-waiting/70 bg-ink-950/90 px-2.5 py-1.5 font-mono text-state-waiting" data-replay="stamp">
      <span className="block text-[10px] tracking-wider uppercase">
        {t('replay.title')} · {t('replay.notLive')}
        {replay.simulated && ` · ${t('replay.simulated')}`}
      </span>
      <time dateTime={new Date(replay.now).toISOString()} className="block text-2xl leading-tight font-semibold tabular-nums">
        {storyClock(locale, replay.now)}
      </time>
    </div>
  );
}

function Panel({ replay, className }: { replay: ReplayState; className: string }) {
  const t = useT();
  const locale = useLocale();
  const demo = useOfficeStore((s) => s.connection.mode === 'demo');
  const { moment, summary } = replay;
  const ended = replay.second >= replay.duration;
  const caption = moment ? momentCaption(locale, moment) : ended ? t(`replay.end.${summary.unproven === 0 ? 'clear' : summary.unproven === 1 ? 'one' : 'many'}`, { count: summary.unproven }) : '';
  const back = demo ? t('replay.backDemo') : t('replay.backLive');

  return (
    <section aria-label={t('replay.title')} className={cx('pointer-events-none absolute right-0 bottom-0 left-0 z-20 flex flex-col items-center gap-2 p-3', className)}>
      <p
        role="status"
        data-replay="caption"
        className={cx(
          'max-w-xl rounded-lg px-4 py-2.5 text-center text-lg leading-snug font-semibold text-balance text-ink-100 max-sm:text-base',
          caption ? 'border border-ink-600 bg-ink-950/95 shadow-xl shadow-black/60' : 'invisible',
        )}
        style={moment ? { borderColor: moment.color } : undefined}
      >
        {caption}
      </p>

      <div data-replay="controls" className="pointer-events-auto w-full max-w-xl rounded-lg border border-ink-600 bg-ink-950/95 px-3 pt-2 pb-2.5 shadow-xl shadow-black/60">
        <Track replay={replay} />
        <div className="mt-1.5 flex items-center gap-1.5">
          <IconButton
            label={ended ? t('replay.again') : replay.playing ? t('replay.pause') : t('replay.play')}
            shortcut="Space"
            onClick={() => activeReplay()?.toggle()}
            className="border-state-waiting/60 text-state-waiting"
          >
            {replay.playing ? <IconPause /> : ended ? <IconReplay /> : <IconPlay />}
          </IconButton>
          <IconButton label={t('replay.previous')} shortcut="P" onClick={() => activeReplay()?.previousMoment()}>
            <IconSkip className="-scale-x-100" />
          </IconButton>
          <IconButton label={t('replay.next')} shortcut="N" onClick={() => activeReplay()?.nextMoment()} disabled={ended}>
            <IconSkip />
          </IconButton>
          <span className="min-w-0 flex-1 truncate px-1 text-center font-mono text-[11px] text-ink-300">
            {t('replay.span', { span: span(replay.to - replay.from), seconds: Math.round(replay.duration) })}
          </span>
          <button
            type="button"
            onClick={() => activeReplay()?.close()}
            title={`${t('replay.close')} (Esc)`}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-ink-600 px-3 text-sm text-ink-100 hover:border-ink-400"
          >
            <IconClose size={14} />
            {back}
          </button>
        </div>
      </div>
    </section>
  );
}

function Track({ replay }: { replay: ReplayState }) {
  const t = useT();
  const locale = useLocale();
  const at = (second: number) => `${(second / replay.duration) * 100}%`;
  return (
    <div className="relative h-6">
      <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-ink-700" aria-hidden="true">
        <div className="h-full bg-state-waiting" style={{ width: at(replay.second) }} />
      </div>
      {replay.moments.map((m) => (
        <span
          key={m.id}
          aria-hidden="true"
          className={cx('absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-950', m === replay.moment && 'scale-150')}
          style={{ left: at(m.second), backgroundColor: m.color }}
        />
      ))}
      <input
        type="range"
        min={0}
        max={replay.duration}
        step={0.1}
        value={replay.second}
        onChange={(e) => activeReplay()?.seek(Number(e.target.value))}
        aria-label={t('replay.position')}
        aria-valuetext={storyClock(locale, replay.now)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 focus-visible:opacity-40"
      />
    </div>
  );
}

function useReplayKeys(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      const session = activeReplay();
      const target = e.target as HTMLElement | null;
      if (!session || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(target)) return;
      // Walking around in the replayed office uses the keyboard itself.
      if (useOfficeStore.getState().viewMode !== 'overview') return;
      // Focused buttons, lists and tabs keep their own keys.
      const owned = !!target?.closest?.('button,a,[role="tab"],[role="listbox"],[role="radiogroup"]');
      if (e.key === ' ' && !owned) session.toggle();
      else if (e.key === 'ArrowLeft' && !owned) session.seek(session.position - NUDGE);
      else if (e.key === 'ArrowRight' && !owned) session.seek(session.position + NUDGE);
      else if (e.key === 'n' || e.key === 'N') session.nextMoment();
      else if (e.key === 'p' || e.key === 'P') session.previousMoment();
      else return;
      e.preventDefault();
    };
    // Before the office shortcuts: the arrows move the replay instead of the camera.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [on]);
}

/* --------------------------------- top bar --------------------------------- */

export function ReplayButton() {
  const t = useT();
  const replaying = useOfficeStore((s) => s.replay !== null);
  return (
    <button
      type="button"
      onClick={() => {
        const session = activeReplay();
        if (session) session.close();
        else void openReplay();
      }}
      aria-pressed={replaying}
      aria-label={t('replay.button')}
      title={replaying ? t('replay.close') : t('replay.buttonTitle')}
      className={cx(
        'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-2 text-sm',
        replaying ? 'border-state-waiting/60 bg-state-waiting/10 text-state-waiting' : 'border-ink-700 bg-ink-900/90 text-ink-200 hover:border-ink-500 hover:text-ink-100',
      )}
    >
      <IconReplay />
      <span className="hidden lg:inline">{t('replay.button')}</span>
    </button>
  );
}

/** Takes the place of the connection indicator. */
export function ReplayIndicator() {
  const t = useT();
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded border border-dashed border-state-waiting/60 px-1.5 py-1 font-mono text-[11px] text-state-waiting uppercase">
      [{t('replay.title')}]<span className="hidden normal-case lg:inline">{t('replay.notLive')}</span>
    </span>
  );
}

const icon = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

export const IconReplay = (p: SVGProps<SVGSVGElement>) => (
  <svg {...icon} {...p}>
    <path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5M12 8v4.5l3 1.8" />
  </svg>
);
const IconPause = () => (
  <svg {...icon}>
    <path d="M8 5v14M16 5v14" />
  </svg>
);
const IconSkip = (p: SVGProps<SVGSVGElement>) => (
  <svg {...icon} {...p}>
    <path d="M6 5l9 7-9 7zM19 5v14" />
  </svg>
);
