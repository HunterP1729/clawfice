import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { goToLanding, goToOffice, IS_PAGES_BUILD } from '../Router.tsx';
import { useT } from '../i18n/index.ts';
import { IconClose, IconGitHub, IconMenu, Logo } from './icons.tsx';
import { Wordmark } from '../brand/Logo.tsx';
import { REPO_URL } from './links.ts';
import { buttonClass, cx, ExternalLink } from './ui.tsx';

export const NAV_SECTIONS = [
  { id: 'features', key: 'landing.nav.features' },
  { id: 'mole', key: 'landing.nav.mole' },
  { id: 'install', key: 'landing.nav.install' },
  { id: 'privacy', key: 'landing.nav.privacy' },
  { id: 'faq', key: 'landing.nav.faq' },
] as const;

/**
 * Anchor clicks: the Router scrolls on hashchange; when the hash is already the
 * same (second click) no event fires, so scroll manually in that case.
 */
export function onAnchorClick(e: MouseEvent<HTMLAnchorElement>, id: string, after?: () => void): void {
  after?.();
  if (window.location.hash === `#${id}`) {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

export function Nav() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Mobile menu: close on Escape / outside click / desktop resize.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && (panelRef.current?.contains(target) || toggleRef.current?.contains(target))) return;
      setOpen(false);
    };
    const mql = window.matchMedia?.('(min-width: 1024px)');
    const onMql = () => mql?.matches && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    mql?.addEventListener?.('change', onMql);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
      mql?.removeEventListener?.('change', onMql);
    };
  }, [open]);

  return (
    <header
      className={cx(
        'fixed inset-x-0 top-0 z-50 transition-colors duration-200',
        scrolled || open ? 'bg-shade' : 'bg-shade lg:bg-transparent',
      )}
    >
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
        className="sr-only rounded bg-sun px-3 py-2 text-sm font-medium text-shade focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {t('landing.nav.skip')}
      </a>
      <nav aria-label={t('landing.nav.label')} className="site-wrap flex h-16 items-center gap-3">
        <a
          href="#/"
          onClick={(e) => {
            e.preventDefault();
            setOpen(false);
            goToLanding();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex shrink-0 items-center gap-2.5 rounded-md py-1"
          aria-label={t('landing.nav.home')}
        >
          <Logo size={26} />
          <Wordmark className="h-4" />
        </a>

        <ul className="ml-6 hidden items-center gap-1 lg:flex">
          {NAV_SECTIONS.map((s) => (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                onClick={(e) => onAnchorClick(e, s.id)}
                className="px-3 py-2 text-sand-200 transition-colors hover:text-sun"
              >
                {t(s.key)}
              </a>
            </li>
          ))}
        </ul>

        <div className="ml-auto flex items-center gap-2">
          {!IS_PAGES_BUILD && (
            <div className="hidden md:block">
              <button type="button" onClick={() => goToOffice('live')} className={buttonClass('secondary', 'h-9 px-3')}>
                {t('landing.nav.openOffice')}
              </button>
            </div>
          )}
          <ExternalLink
            href={REPO_URL}
            className="inline-flex size-9 items-center justify-center text-sand-200 transition-colors hover:text-sun"
            aria-label={`${t('landing.nav.github')} (${t('landing.a11y.newTab')})`}
            title="GitHub"
          >
            <IconGitHub size={19} />
          </ExternalLink>
          <button
            ref={toggleRef}
            type="button"
            className="inline-flex size-9 items-center justify-center text-sand-100 lg:hidden"
            aria-expanded={open}
            aria-controls="landing-mobile-menu"
            aria-label={open ? t('landing.nav.closeMenu') : t('landing.nav.openMenu')}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <IconClose size={20} /> : <IconMenu size={20} />}
          </button>
        </div>
      </nav>

      <div
        id="landing-mobile-menu"
        ref={panelRef}
        hidden={!open}
        className="bg-shade lg:hidden"
      >
        <ul className="site-wrap flex flex-col py-3">
          {NAV_SECTIONS.map((s) => (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                onClick={(e) => onAnchorClick(e, s.id, () => setOpen(false))}
                className="block py-3 text-lg text-sand-100 hover:text-sun"
              >
                {t(s.key)}
              </a>
            </li>
          ))}
          {!IS_PAGES_BUILD && (
            <li className="pt-3 pb-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  goToOffice('live');
                }}
                className={buttonClass('secondary', 'h-9 px-3')}
              >
                {t('landing.nav.openOffice')}
              </button>
            </li>
          )}
        </ul>
      </div>
    </header>
  );
}
