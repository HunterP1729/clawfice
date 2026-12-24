/**
 * Public landing page (also the GitHub Pages home): a walk through the real office, then a
 * concrete wall with how to install it, what it sends, questions and credits.
 * Sections are addressable by id (#features, #install, #privacy, #faq, #credits); the Router
 * scrolls to them on hash changes.
 */
import '@fontsource-variable/archivo/wdth.css';
import { useEffect } from 'react';
import { useT } from '../i18n/index.ts';
import { Credits, Footer } from './Credits.tsx';
import { Faq } from './Faq.tsx';
import { Install } from './Install.tsx';
import { Nav } from './Nav.tsx';
import { Privacy } from './Privacy.tsx';
import { Tour } from './Tour.tsx';
import './landing.css';

export default function Landing() {
  const t = useT();

  useEffect(() => {
    document.title = `${t('brand.name')} — ${t('brand.slogan')}`;
  }, [t]);

  useEffect(() => {
    // The Router scrolls on hash changes, but on a cold load of "#install" this lazy
    // chunk may not have been rendered yet; scroll once after the first paint.
    const anchor = window.location.hash.replace(/^#\/?/, '');
    if (!anchor || anchor.startsWith('office')) return;
    const id = window.requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView({ block: 'start' }));
    return () => window.cancelAnimationFrame(id);
  }, []);

  return (
    <div className="site min-h-dvh bg-shade text-sand-100">
      <Nav />
      <main id="main" tabIndex={-1} className="outline-none">
        <Tour />
        <div className="site-wall text-wall-ink">
          <Install />
        </div>
        <Privacy />
        <div className="site-wall text-wall-ink">
          <Faq />
          <Credits />
        </div>
      </main>
      <Footer />
    </div>
  );
}
