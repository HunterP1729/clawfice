/** How a round with the Mole ended: what was planted, where, and what the agent really wrote. */
import { useEffect, useRef } from 'react';
import { useT } from '../i18n/index.ts';
import { lineNumbers } from '../mole/plant.ts';
import { useMole, type Verdict } from '../state/mole.ts';
import { useRestoreFocus } from './hooks.ts';
import { cx } from './ui.tsx';

export function MoleVerdict() {
  const verdict = useMole((s) => s.verdict);
  return verdict && <Card key={verdict.item.id + verdict.outcome} verdict={verdict} />;
}

const BUTTON = 'rounded-md border border-ink-600 px-3 py-1.5 text-sm text-ink-100 hover:border-ink-400';

function Card({ verdict }: { verdict: Verdict }) {
  const t = useT();
  const { dismiss, open } = useMole.getState();
  const { outcome, plant, sample, item, moleName } = verdict;
  const title = useRef<HTMLHeadingElement>(null);
  useRestoreFocus(true);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  return (
    <section
      aria-label={t('mole.title')}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        dismiss();
      }}
      // Low on the screen: the Mole is on stage in the middle.
      className="absolute inset-x-3 bottom-3 z-30 mx-auto max-h-[60%] max-w-2xl max-sm:max-h-[42%] overflow-y-auto rounded-lg border border-ink-600 bg-ink-900/95 p-4 shadow-2xl shadow-black/70"
    >
      <h2 ref={title} tabIndex={-1} className={cx('font-semibold outline-none', plant ? 'text-lg' : 'text-sm', outcome === 'missed' ? 'text-state-error' : 'text-state-available')}>
        {t(`mole.${outcome}.title`)}
      </h2>
      {plant && (
        <>
          <p className="mt-1 text-sm text-ink-200">{t(`mole.why.${plant.kind}`)}</p>
          <p className="mt-3 font-mono text-xs text-ink-300">{t('mole.line', { line: lineNumbers(sample.lines, sample.from)[plant.original] ?? '', file: sample.file })}</p>
          <dl className="mt-1 divide-y divide-ink-700 rounded border border-ink-700 bg-ink-950 text-xs">
            <Code label={t('mole.now')} code={plant.now} none={t('mole.gone')} />
            <Code label={t('mole.was')} code={plant.was} />
          </dl>
          <p className="mt-3 text-xs text-ink-300">{moleName ? t('mole.who', { name: moleName }) : t('mole.nobody')}</p>
        </>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {plant && (
          <button type="button" onClick={() => open(item)} className={BUTTON}>
            {t('mole.readReal')}
          </button>
        )}
        <button type="button" onClick={dismiss} className={BUTTON}>
          {t('mole.close')}
        </button>
      </div>
    </section>
  );
}

function Code({ label, code, none = '' }: { label: string; code: string; none?: string }) {
  return (
    <div className="flex flex-col gap-x-3 px-3 py-2 sm:flex-row">
      <dt className="w-28 shrink-0 text-ink-300">{label}</dt>
      <dd className={cx('min-w-0 break-words', code ? 'font-mono text-ink-100 [font-variant-ligatures:none]' : 'text-ink-300 italic')}>{code.trim() || none}</dd>
    </div>
  );
}
