/** Building blocks shared by the landing sections. */
import { useEffect, useRef, useState, type AnchorHTMLAttributes, type ReactNode } from 'react';
import { useT } from '../i18n/index.ts';
import { copyToClipboard } from './clipboard.ts';
import { IconCheck, IconCopy } from './icons.tsx';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

/* ------------------------------ Headings --------------------------------- */

const SIZES = {
  hero: 'text-[clamp(2.5rem,4.3vw,4.5rem)] leading-[1.02]',
  stop: 'text-[clamp(2.1rem,3.4vw,3.5rem)] leading-[1.06]',
  section: 'text-[clamp(2.1rem,3.4vw,3.5rem)] leading-[1.06]',
};

export function Heading({ as: Tag, id, size = 'section', className, children }: { as: 'h1' | 'h2'; id: string; size?: keyof typeof SIZES; className?: string; children: ReactNode }) {
  return (
    <Tag id={id} className={cx('site-heading text-balance', SIZES[size], className)}>
      {children}
    </Tag>
  );
}

/* ------------------------------- Links ----------------------------------- */

type ButtonVariant = 'primary' | 'secondary';

const BUTTON_BASE = 'inline-flex h-12 items-center justify-center px-6 text-base font-semibold transition-colors select-none';
const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-sun text-shade hover:bg-sand-100',
  secondary: 'border border-sand-200/60 text-sand-100 hover:border-sand-100 hover:bg-sand-100 hover:text-shade',
};

export function buttonClass(variant: ButtonVariant = 'secondary', className?: string): string {
  return cx(BUTTON_BASE, BUTTON_VARIANTS[variant], className);
}

/** External link: opens in a new tab, never leaks the opener, announces the new tab to screen readers. */
export function ExternalLink({
  href,
  children,
  className,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const t = useT();
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className} {...rest}>
      {children}
      <span className="sr-only"> ({t('landing.a11y.newTab')})</span>
    </a>
  );
}

/* ----------------------------- Copy / code -------------------------------- */

type CopyState = 'idle' | 'copied' | 'failed';

export function CopyButton({ text, className }: { text: string; className?: string }) {
  const t = useT();
  const [state, setState] = useState<CopyState>('idle');
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onCopy = async () => {
    const ok = await copyToClipboard(text);
    setState(ok ? 'copied' : 'failed');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), 2000);
  };

  const label = state === 'copied' ? t('landing.copy.done') : state === 'failed' ? t('landing.copy.failed') : t('landing.copy.action');

  return (
    <>
      <button
        type="button"
        onClick={onCopy}
        className={cx(
          'inline-flex h-9 shrink-0 items-center gap-2 px-3 text-sm transition-colors hover:text-sun',
          state === 'copied' ? 'text-state-available' : state === 'failed' ? 'text-state-waiting' : 'text-sand-200',
          className,
        )}
        aria-label={`${t('landing.copy.action')}: ${text.split('\n')[0]}`}
        title={state === 'failed' ? t('landing.copy.failedHint') : undefined}
      >
        {state === 'copied' ? <IconCheck size={13} /> : <IconCopy size={13} />}
        <span aria-hidden="true">{label}</span>
      </button>
      <span role="status" className="sr-only">
        {state === 'idle' ? '' : label}
      </span>
    </>
  );
}

/** Commands with a copy button. */
export function CodeBlock({ lines, className }: { lines: readonly string[]; className?: string }) {
  return (
    <div className={cx('flex items-start justify-between gap-2 bg-shade py-3 pr-2 text-sand-100', className)}>
      <pre className="min-w-0 flex-1 overflow-x-auto px-5 py-1 font-mono text-sm leading-7">
        <code>{lines.join('\n')}</code>
      </pre>
      <CopyButton text={lines.join('\n')} />
    </div>
  );
}
