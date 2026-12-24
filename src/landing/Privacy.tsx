/** What leaves an agent, shown on one real event: the crossed-out lines are dropped inside the hook. */
import { useRef } from 'react';
import { useT } from '../i18n/index.ts';
import { useNearViewport } from './hooks.ts';
import { DOCS } from './links.ts';
import { cx, ExternalLink, Heading } from './ui.tsx';

/** A Claude Code event after a test run. tests in landing.test.tsx compare it with the real hook. */
export const EVENT = {
  hook_event_name: 'PostToolUse',
  session_id: '5f0c2a91-7d3e-4b6a',
  cwd: '/Users/you/shop',
  permission_mode: 'default',
  transcript_path: '/Users/you/.claude/…/5f0c.jsonl',
  tool_name: 'Bash',
  tool_use_id: 'toolu_01A',
  tool_input: { command: 'npm test -- checkout' },
  tool_response: { stdout: 'Tests  12 passed (12)' },
};
export const DROPPED = ['transcript_path', 'tool_input', 'tool_response'];
/** The hook reads the command and its output, and passes on only this. */
export const ADDED = { check: { kind: 'test', result: 'passed' } };

const show = (value: unknown) => JSON.stringify(value).replaceAll('":', '": ').replaceAll(',"', ', "');

export function Privacy() {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useNearViewport(ref, { rootMargin: '0px 0px -30% 0px', once: true, fallback: true });
  return (
    <section id="privacy" aria-labelledby="privacy-title" className="scroll-mt-16 bg-shade text-sand-100">
      <div className="site-wrap py-24 lg:py-32">
        <Heading as="h2" id="privacy-title" className="max-w-3xl">
          {t('landing.privacy.title')}
        </Heading>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-sand-200">{t('landing.privacy.lead')}</p>

        <figure className="mt-12" ref={ref}>
          <figcaption className="text-sand-200">{t('landing.privacy.caption')}</figcaption>
          <div className={cx('site-event mt-4 overflow-x-auto border border-sand-300/25 bg-black/30 py-5 font-mono text-sm leading-8 sm:text-base sm:leading-9', seen && 'is-seen')}>
            <ul className="min-w-max">
              {Object.entries(EVENT).map(([key, value]) => {
                const dropped = DROPPED.includes(key);
                return (
                  <li key={key} className="px-5 sm:px-7">
                    {dropped ? (
                      <del className="site-dropped text-sand-300">
                        <span className="sr-only">{t('landing.privacy.dropped')} </span>
                        {key}: {show(value)}
                      </del>
                    ) : (
                      <>
                        <span className="text-sand-300">{key}:</span> {show(value)}
                      </>
                    )}
                  </li>
                );
              })}
              <li className="px-5 text-sun sm:px-7">
                <ins className="no-underline">check: {show(ADDED.check)}</ins>
              </li>
            </ul>
          </div>
        </figure>

        <div className="mt-10 grid max-w-5xl gap-x-16 gap-y-5 text-sand-200 md:grid-cols-2">
          <p className="leading-relaxed">{t('landing.privacy.path')}</p>
          <p className="leading-relaxed">{t('landing.privacy.chat')}</p>
        </div>
        <p className="mt-6">
          <ExternalLink href={DOCS.privacy} className="site-link">
            {t('landing.privacy.docs')}
          </ExternalLink>
        </p>
      </div>
    </section>
  );
}
