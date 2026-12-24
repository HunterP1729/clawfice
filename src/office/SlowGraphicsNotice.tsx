import { useState } from 'react';
import { useLocale } from '../i18n/index.ts';
import { officeString } from './strings.ts';

/** The browser draws 3D on the processor: say so, and how to fix it. */
export function SlowGraphicsNotice() {
  const locale = useLocale();
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div role="status" className="absolute top-3 left-1/2 z-50 w-[min(32rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-lg border border-state-waiting/60 bg-ink-900 p-3 text-sm text-ink-200 shadow-xl">
      <p className="font-semibold text-state-waiting">{officeString(locale, 'softwareTitle')}</p>
      <p className="mt-1 leading-snug">{officeString(locale, 'softwareBody')}</p>
      <button type="button" onClick={() => setOpen(false)} className="mt-2 rounded border border-ink-600 px-2 py-1 text-xs hover:border-ink-400">
        {officeString(locale, 'dismiss')}
      </button>
    </div>
  );
}
