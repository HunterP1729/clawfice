import { useT } from '../i18n/index.ts';
import { useOfficeStore, type Locale } from '../state/store.ts';

const LANGUAGES: { id: Locale; name: string }[] = [
  { id: 'en', name: 'English' },
  { id: 'pt-BR', name: 'Português (BR)' },
];

/** Interface language, as a dropdown. */
export function LanguageSelect() {
  const t = useT();
  const locale = useOfficeStore((s) => s.settings.locale);
  const updateSettings = useOfficeStore((s) => s.updateSettings);
  return (
    <select
      aria-label={t('app.language')}
      value={locale}
      onChange={(e) => updateSettings({ locale: e.target.value as Locale })}
      className="h-9 w-28 rounded-md border border-ink-700 bg-ink-850 px-2 font-mono text-xs text-ink-100 hover:border-ink-500"
    >
      {LANGUAGES.map((l) => (
        <option key={l.id} value={l.id} lang={l.id}>
          {l.name}
        </option>
      ))}
    </select>
  );
}
