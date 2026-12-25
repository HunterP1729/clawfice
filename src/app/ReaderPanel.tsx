/**
 * Reading a finished change, over the office. Demo mode only for now, with made-up code. The Mole
 * may have planted a bug in the copy shown here (see src/state/mole.ts).
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useT } from '../i18n/index.ts';
import { lineNumbers, type Line } from '../mole/plant.ts';
import { shownPlant, useMole, type Reading } from '../state/mole.ts';
import { useRestoreFocus } from './hooks.ts';
import { IconClose } from './icons.tsx';
import { cx, Tag } from './ui.tsx';

export function ReaderPanel() {
  const reading = useMole((s) => s.reading);
  // A new change starts with nothing picked.
  return reading && <Reader key={`${reading.item.id}:${reading.openedAt}`} reading={reading} />;
}

const ROW: Record<Line['type'], string> = {
  add: 'bg-state-available/10 text-ink-100',
  del: 'bg-state-error/10 text-ink-300',
  same: 'text-ink-300',
};
const MARK: Record<Line['type'], string> = { add: '+', del: '−', same: ' ' };

function Reader({ reading }: { reading: Reading }) {
  const t = useT();
  const enabled = useMole((s) => s.enabled);
  const { close, approve, flag } = useMole.getState();
  const { item, sample } = reading;
  const planted = shownPlant(reading, enabled);
  const lines = planted?.lines ?? sample.lines;
  const numbers = useMemo(() => lineNumbers(lines, sample.from), [lines, sample.from]);
  const [picked, setPicked] = useState<number | null>(null);
  /** Line number the Mole had nothing to do with. */
  const [innocent, setInnocent] = useState<number | null>(null);
  const root = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const playing = enabled && !reading.revealed;

  useRestoreFocus(true);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  const pick = (i: number | null) => {
    setPicked(i);
    setInnocent(null);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      // Not the camera's or the drawer's Escape.
      e.preventDefault();
      e.stopPropagation();
      close();
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...(root.current?.querySelectorAll<HTMLButtonElement>('[data-line]') ?? [])];
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    e.preventDefault();
    rows[at + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
  };
  // No ligatures in the code: `!==` and `<=` must look like what they are.
  const first = lines.findIndex((l) => l.type !== 'del');
  const status =
    innocent !== null
      ? t('reader.notMole', { line: innocent })
      : !playing
        ? t('reader.hint.plain')
        : picked !== null
          ? t('reader.picked', { line: numbers[picked] ?? '' })
          : t('reader.hint');

  return (
    <section
      ref={root}
      aria-label={t('reader.label', { name: item.agentName })}
      onKeyDown={onKeyDown}
      className="absolute inset-0 z-30 flex justify-center bg-ink-950/60 p-3 sm:p-6"
    >
      <div className="flex max-h-full w-full max-w-4xl flex-col self-center overflow-hidden rounded-lg border border-ink-700 bg-ink-900 shadow-2xl shadow-black/70">
        <header className="flex items-start gap-3 border-b border-ink-700 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 ref={title} tabIndex={-1} className="text-base leading-snug font-semibold text-ink-100 outline-none">
              {sample.title}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-300">
              <span style={{ color: item.color }}>{item.agentName}</span>
              <span className="font-mono break-all">{sample.file}</span>
              <Tag tone="demo">{t('reader.simulated')}</Tag>
            </p>
          </div>
          <button type="button" onClick={close} aria-label={t('reader.close')} title={t('reader.close')} className="-mr-1 rounded p-1 text-ink-300 hover:text-ink-100">
            <IconClose size={16} />
          </button>
        </header>

        <div className="border-b border-ink-700 px-4 py-3">
          <h3 className="text-xs font-semibold text-ink-300">{t('reader.asked')}</h3>
          <p className="mt-1 max-w-prose text-sm leading-relaxed text-ink-100">{sample.asked}</p>
          {reading.revealed && enabled && reading.plant && <p className="mt-2 text-sm text-state-available">{t('reader.original')}</p>}
        </div>

        <div role="group" aria-label={t('reader.code')} className="min-h-0 flex-1 overflow-auto overscroll-contain py-2">
          <div className="w-max min-w-full font-mono text-[13px] leading-6 [font-variant-ligatures:none]">
            {lines.map((l, i) => {
              const body = (
                <>
                  <span className="w-12 shrink-0 pr-3 text-right text-ink-400 select-none">{numbers[i]}</span>
                  <span className="w-5 shrink-0 select-none">{MARK[l.type]}</span>
                  <span className="pr-6 whitespace-pre">{l.text || ' '}</span>
                </>
              );
              if (l.type === 'del') {
                return (
                  <del key={i} className={cx('flex border-l-2 border-transparent no-underline', ROW.del)}>
                    {body}
                  </del>
                );
              }
              const on = picked === i;
              return (
                <button
                  key={i}
                  type="button"
                  data-line={i}
                  tabIndex={(picked ?? first) === i ? 0 : -1}
                  aria-pressed={on}
                  aria-label={t('reader.line', { line: numbers[i] ?? '', type: t(`reader.type.${l.type}`), text: l.text.trim() || t('reader.empty') })}
                  onClick={() => pick(on ? null : i)}
                  className={cx(
                    'flex w-full border-l-2 text-left focus-visible:-outline-offset-2',
                    on ? 'border-state-waiting bg-state-waiting/20 text-ink-100' : cx('border-transparent hover:bg-ink-700/60', ROW[l.type]),
                  )}
                >
                  {body}
                </button>
              );
            })}
          </div>
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t border-ink-700 px-4 py-3">
          <p role="status" className="min-w-0 flex-1 basis-64 text-xs leading-relaxed text-ink-300">
            {status}
          </p>
          {playing && (
            <button
              type="button"
              disabled={picked === null}
              onClick={() => {
                if (picked === null || flag(picked)) return;
                setInnocent(numbers[picked]);
                setPicked(null);
              }}
              className="rounded-md border border-ink-600 px-3 py-2 text-sm text-ink-100 hover:border-ink-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t('reader.flag')}
            </button>
          )}
          <button type="button" onClick={approve} className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-ink-950 hover:bg-brand-300">
            {t('reader.approve')}
          </button>
        </footer>
      </div>
    </section>
  );
}
