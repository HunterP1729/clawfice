/** The Mole's switch in the settings (off unless the user turns it on), and its results on the review tab. */
import { useMemo, useState } from 'react';
import { useT } from '../i18n/index.ts';
import { FRESH_ROUNDS, summarise, type Tally } from '../mole/record.ts';
import { useMole } from '../state/mole.ts';
import { Switch } from './ui.tsx';

export function MoleSwitch() {
  const t = useT();
  const enabled = useMole((s) => s.enabled);
  return (
    <div className="py-2">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="set-mole" className="text-sm text-ink-200">
          {t('mole.title')}
        </label>
        <Switch id="set-mole" label={t('mole.title')} checked={enabled} onChange={useMole.getState().setEnabled} />
      </div>
      <p className="mt-1 text-xs leading-relaxed text-ink-300">{t('mole.about')}</p>
    </div>
  );
}

export function MoleResults() {
  const t = useT();
  const rounds = useMole((s) => s.rounds);
  const { forget } = useMole.getState();
  const [more, setMore] = useState(false);
  const sum = useMemo(() => summarise(rounds), [rounds]);

  return (
    <section aria-label={t('mole.title')} className="border-b border-ink-700 bg-ink-850 px-3 py-3">
      <h3 className="text-sm font-semibold text-ink-100">{t('mole.title')}</h3>
      <p className="mt-1 text-xs leading-relaxed text-ink-300">{t('mole.on')}</p>
      {sum.all.of > 0 && (
        <>
          <p className="mt-2 flex items-baseline justify-between gap-2 text-sm text-ink-100">
            {t('mole.score', { caught: sum.all.caught, of: sum.all.of })}
            <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="text-xs text-brand hover:underline">
              {t('mole.details')}
            </button>
          </p>
          {more && (
            <>
              <dl className="mt-2 space-y-1 text-xs">
                {sum.kinds.map((k) => (
                  <Row key={k.kind} label={t(`mole.kind.${k.kind}`)} tally={k} />
                ))}
              </dl>
              {sum.later.of > 0 && (
                <dl className="mt-2 space-y-1 border-t border-ink-700 pt-2 text-xs">
                  {sum.fresh.of > 0 && <Row label={t('mole.fresh', { count: FRESH_ROUNDS })} tally={sum.fresh} />}
                  <Row label={t('mole.later')} tally={sum.later} />
                </dl>
              )}
              <p className="mt-2 flex justify-between gap-2 text-[11px] text-ink-400">
                {t('mole.local')}
                <button type="button" onClick={forget} className="shrink-0 text-ink-300 hover:text-ink-100 hover:underline">
                  {t('mole.forget')}
                </button>
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}

function Row({ label, tally }: { label: string; tally: Tally }) {
  const t = useT();
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-ink-300">{label}</dt>
      <dd className="shrink-0 text-ink-100 tabular-nums">{t('mole.tally', { caught: tally.caught, of: tally.of })}</dd>
    </div>
  );
}
