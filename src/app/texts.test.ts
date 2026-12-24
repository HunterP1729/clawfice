/**
 * Every text key used in the source (app shell, landing page, 3D office) must have a text:
 * a missing one would show the raw key.
 */
import { describe, expect, it } from 'vitest';
import { messages } from '../i18n/index.ts';

const sources = import.meta.glob(['/src/app/**/*.{ts,tsx}', '/src/landing/**/*.{ts,tsx}', '/src/office/**/*.{ts,tsx}', '!**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** First dotted segment of every known key ("app", "landing", "state", ...). */
const namespaces = new Set(Object.keys(messages).map((k) => k.split('.')[0]));

/** Keys passed as a string literal to t('...') / translate('...'). */
function literalCalls(code: string): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(/\bt\(\s*(['"])([\w.-]+)\1/g)) out.push(m[2]);
  for (const m of code.matchAll(/\btranslate\(\s*(['"])([\w.-]+)\1/g)) out.push(m[2]);
  return out;
}

/** Template-literal keys such as t(`landing.faq.${id}.q`) → a regex over the dictionary keys. */
function templateCalls(code: string): { source: string; re: RegExp }[] {
  const out: { source: string; re: RegExp }[] = [];
  for (const m of code.matchAll(/\b(?:t|translate)\(\s*`([^`]+)`/g)) {
    const tpl = m[1];
    if (!tpl.includes('${')) continue;
    const pattern = tpl
      .split(/\$\{[^}]*\}/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('[\\w-]+');
    out.push({ source: tpl, re: new RegExp(`^${pattern}$`) });
  }
  return out;
}

/** Quoted string literals shaped like a key of a known namespace (e.g. noteKey: 'landing.x.y'). */
function keyLikeLiterals(code: string): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(/(['"])([a-zA-Z]+(?:\.[\w-]+)+)\1/g)) {
    const key = m[2];
    if (namespaces.has(key.split('.')[0]) && !/\.(tsx?|css|m?js|json|html|svg|png)$/.test(key)) out.push(key);
  }
  return out;
}

it('has no empty texts', () => {
  for (const [k, v] of Object.entries(messages)) expect(v.trim(), k).not.toBe('');
});

describe('text keys used in source files', () => {
  it('scans the UI source tree', () => {
    const files = Object.keys(sources);
    expect(files.some((f) => f.startsWith('/src/app/'))).toBe(true);
    expect(files.some((f) => f.startsWith('/src/landing/'))).toBe(true);
    expect(files.some((f) => f.startsWith('/src/office/'))).toBe(true);
    // Guard against the extraction regexes silently matching nothing.
    const code = Object.values(sources);
    expect(code.flatMap(literalCalls).length).toBeGreaterThan(100);
    expect(code.flatMap(templateCalls).length).toBeGreaterThan(5);
    expect(code.flatMap(keyLikeLiterals).length).toBeGreaterThan(100);
  });

  it('every literal t()/translate() key has a text', () => {
    const missing: string[] = [];
    for (const [file, code] of Object.entries(sources)) {
      for (const key of literalCalls(code)) {
        if (!(key in messages)) missing.push(`${key} (${file})`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('every key-shaped string literal of a known namespace has a text', () => {
    const missing: string[] = [];
    for (const [file, code] of Object.entries(sources)) {
      for (const key of keyLikeLiterals(code)) {
        if (!(key in messages)) missing.push(`${key} (${file})`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('every template-literal key prefix resolves to at least one key', () => {
    const unresolved: string[] = [];
    for (const [file, code] of Object.entries(sources)) {
      for (const { source, re } of templateCalls(code)) {
        if (!Object.keys(messages).some((k) => re.test(k))) unresolved.push(`${source} (${file})`);
      }
    }
    expect(unresolved).toEqual([]);
  });
});
