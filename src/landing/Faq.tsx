import { useT } from '../i18n/index.ts';
import { IconPlus } from './icons.tsx';
import { Heading } from './ui.tsx';

export const FAQ_IDS = ['cost', 'performance', 'providers', 'demo', 'mole', 'unknown', 'windows', 'uninstall'] as const;

export function Faq() {
  const t = useT();
  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-16">
      <div className="site-wrap grid gap-x-16 gap-y-10 pt-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:pt-32">
        <Heading as="h2" id="faq-title">
          {t('landing.faq.title')}
        </Heading>
        <div className="divide-y divide-wall-ink/30 border-y border-wall-ink/30">
          {FAQ_IDS.map((id) => (
            <details key={id} className="site-faq">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg font-semibold">
                {t(`landing.faq.${id}.q`)}
                <IconPlus size={18} className="site-faq-icon shrink-0" />
              </summary>
              <p className="max-w-prose pb-6 leading-relaxed text-wall-soft">{t(`landing.faq.${id}.a`)}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
