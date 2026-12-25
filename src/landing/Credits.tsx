import { IS_PAGES_BUILD } from '../Router.tsx';
import { useT } from '../i18n/index.ts';
import { ADAPTER_REQUEST_URL, AUTHOR, DOCS, ORIGINAL, REPO_URL } from './links.ts';
import { ExternalLink, Heading } from './ui.tsx';
import { Wordmark } from '../brand/Logo.tsx';

const ADDED = ['proof', 'trouble', 'review', 'mole', 'agents', 'team', 'look'] as const;

/** Where Clawfice comes from, and what is new in it. */
export function Credits() {
  const t = useT();
  const links = [
    { href: REPO_URL, label: t('landing.credits.source') },
    { href: DOCS.contributing, label: t('landing.credits.contributing') },
    { href: ADAPTER_REQUEST_URL, label: t('landing.credits.adapter') },
    { href: ORIGINAL.repo, label: t('landing.credits.original') },
  ];
  return (
    <section id="credits" aria-labelledby="credits-title" className="scroll-mt-16">
      <div className="site-wrap grid gap-x-16 gap-y-10 py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:py-32">
        <Heading as="h2" id="credits-title">
          {t('landing.credits.title')}
        </Heading>
        <div>
          <p className="max-w-prose text-lg leading-relaxed">{t('landing.credits.body')}</p>
          <h3 className="mt-12 text-xl font-semibold">{t('landing.credits.new')}</h3>
          <dl className="mt-5 grid gap-x-10 gap-y-7 sm:grid-cols-2">
            {ADDED.map((id) => (
              <div key={id}>
                <dt className="font-semibold">{t(`landing.credits.${id}.title`)}</dt>
                <dd className="mt-1 leading-relaxed text-wall-soft">{t(`landing.credits.${id}.body`)}</dd>
              </div>
            ))}
          </dl>
          <ul className="mt-12 flex flex-wrap gap-x-8 gap-y-3">
            {links.map((l) => (
              <li key={l.href}>
                <ExternalLink href={l.href} className="site-link">
                  {l.label}
                </ExternalLink>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  const t = useT();
  const links = [
    { href: REPO_URL, label: 'GitHub' },
    { href: DOCS.license, label: t('landing.footer.license') },
    { href: DOCS.privacy, label: t('landing.footer.privacy') },
    { href: DOCS.security, label: t('landing.footer.security') },
    { href: DOCS.changelog, label: t('landing.footer.changelog') },
    { href: DOCS.attributions, label: t('landing.footer.attributions') },
  ];
  return (
    <footer className="bg-shade text-sand-300">
      <div className="site-wrap py-14">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-md">
            <div className="flex items-end gap-3">
              <Wordmark className="h-5" />
              <span className="text-sm leading-none text-sand-300">{__APP_VERSION__}</span>
            </div>
            <p className="mt-3 text-sm">
              {t('landing.footer.madeBy')}{' '}
              <ExternalLink href={AUTHOR.github} className="text-sand-100 underline underline-offset-4 hover:text-sun">
                {AUTHOR.name}
              </ExternalLink>
              . {t('landing.footer.basedOn')}{' '}
              <ExternalLink href={ORIGINAL.repo} className="text-sand-100 underline underline-offset-4 hover:text-sun">
                {ORIGINAL.name}
              </ExternalLink>
              . {t('landing.footer.mit')}
            </p>
            {IS_PAGES_BUILD && <p className="mt-2 text-sm">{t('landing.footer.pagesBuild')}</p>}
          </div>
          <nav aria-label={t('landing.footer.navLabel')}>
            <ul className="grid grid-cols-2 gap-x-8 gap-y-2 sm:grid-cols-3">
              {links.map((l) => (
                <li key={l.href}>
                  <ExternalLink href={l.href} className="text-sm transition-colors hover:text-sand-100">
                    {l.label}
                  </ExternalLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <p className="mt-10 max-w-prose text-sm leading-relaxed">{t('landing.footer.disclaimer')}</p>
      </div>
    </footer>
  );
}
