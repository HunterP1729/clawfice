/**
 * The texts of the app and the website, by key. Split by owner to avoid edit conflicts:
 * common.ts (states/shared), app.ts (app shell), landing.ts (site), trust.ts, replay.ts, mole.ts.
 * Usage: const t = useT(); t('state.working') / t('activity.tool.start', { tool: 'Read' })
 * A missing key falls back to the key itself.
 */
import { commonMessages } from './common.ts';
import { appMessages } from './app.ts';
import { landingMessages } from './landing.ts';
import { moleMessages } from './mole.ts';
import { replayMessages } from './replay.ts';
import { trustMessages } from './trust.ts';

export type Dict = Record<string, string>;

export const messages: Dict = { ...commonMessages, ...appMessages, ...landingMessages, ...trustMessages, ...replayMessages, ...moleMessages };

export function translate(key: string, params?: Record<string, string | number>): string {
  const raw = messages[key] ?? key;
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, name: string) => (params[name] !== undefined ? String(params[name]) : `{${name}}`));
}

/** The same function every time, so it is safe in dependency lists. */
export function useT(): typeof translate {
  return translate;
}
