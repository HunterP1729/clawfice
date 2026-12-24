import { useState } from 'react';
import { useT } from '../i18n/index.ts';
import { DOCS, REPO_URL } from './links.ts';
import { CodeBlock, cx, ExternalLink, Heading } from './ui.tsx';

const AGENTS = [
  { id: 'claude', name: 'Claude Code', connect: 'npm run setup' },
  { id: 'codex', name: 'Codex', connect: 'npm run agents:install -- codex' },
  { id: 'hermes', name: 'Hermes', connect: 'npm run agents:install -- hermes' },
  { id: 'openclaw', name: 'OpenClaw', connect: 'npm run agents:install -- openclaw' },
] as const;

export function Install() {
  const t = useT();
  const [agent, setAgent] = useState<(typeof AGENTS)[number]>(AGENTS[0]);
  const steps = [
    { id: 'get', lines: [`git clone ${REPO_URL}.git`, 'cd clawfice', 'npm install'] },
    { id: 'connect', lines: [agent.connect], note: t(`landing.install.note.${agent.id}`) },
    { id: 'start', lines: ['npm start'] },
  ];
  return (
    <section id="install" aria-labelledby="install-title" className="scroll-mt-16">
      <div className="site-wrap grid gap-x-16 gap-y-10 py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:py-32">
        <div>
          <Heading as="h2" id="install-title">
            {t('landing.install.title')}
          </Heading>
          <p className="mt-5 max-w-md text-lg leading-relaxed">{t('landing.install.lead')}</p>
          <fieldset className="mt-8">
            <legend className="font-semibold">{t('landing.install.pick')}</legend>
            <div className="mt-3 grid max-w-md grid-cols-2 gap-2">
              {AGENTS.map((a) => (
                <label
                  key={a.id}
                  className={cx(
                    'flex h-12 cursor-pointer items-center border px-4 font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2',
                    a === agent ? 'border-wall-ink bg-wall-ink text-sand-100' : 'border-wall-ink/40 hover:border-wall-ink',
                  )}
                >
                  <input type="radio" name="agent" value={a.id} checked={a === agent} onChange={() => setAgent(a)} className="sr-only" />
                  {a.name}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="mt-8 max-w-md text-wall-soft">{t('landing.install.needs')}</p>
          <p className="mt-3">
            <ExternalLink href={DOCS.installation} className="site-link">
              {t('landing.install.docs')}
            </ExternalLink>
          </p>
        </div>
        <ol className="min-w-0 space-y-8">
          {steps.map((s, i) => (
            <li key={s.id}>
              <h3 className="text-xl font-semibold">
                {i + 1}. {t(`landing.install.${s.id}`)}
              </h3>
              <CodeBlock className="mt-3" lines={s.lines} />
              {s.note && (
                <p className="mt-3 max-w-prose text-wall-soft" aria-live="polite">
                  {s.note}
                </p>
              )}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
