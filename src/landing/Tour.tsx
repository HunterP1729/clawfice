/**
 * The top of the page: the office itself. On wide screens one live 3D view stays in place while the
 * text scrolls and the camera moves from stop to stop. Phones, and computers without 3D, get
 * pictures of the same stops.
 */
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { goToOffice } from '../Router.tsx';
import { useT } from '../i18n/index.ts';
import { STOPS, tour, useTourStop, type Stop } from '../office/camera/tour.ts';
import { softwareRendering } from '../office/webgl.ts';
import { detectWebGL, useHeldTrue, useMediaQuery, useNearViewport } from './hooks.ts';
import { onAnchorClick } from './Nav.tsx';
import { STILLS } from './stills.ts';
import { StageBoundary } from './StageBoundary.tsx';
import { buttonClass, cx, Heading } from './ui.tsx';

const Stage = lazy(() => import('./Stage.tsx'));

export function Tour() {
  const track = useRef<HTMLDivElement>(null);
  const stop = useTourStop((s) => s.stop);
  const wide = useMediaQuery('(min-width: 1024px)');
  const near = useNearViewport(track, { rootMargin: '200px 0px' });
  // Without a graphics chip the pictures look better than the live office at a few frames a second.
  const [live3d] = useState(() => typeof document !== 'undefined' && detectWebGL() && !softwareRendering());
  const mounted = useHeldTrue(wide && live3d && near, 6000);

  useEffect(() => {
    const el = track.current;
    if (!el || !wide) return;
    const update = () => {
      const { top, height } = el.getBoundingClientRect();
      // Already gone, on the way to the office.
      if (height === 0) return;
      const step = height / STOPS.length;
      tour.progress = Math.min(STOPS.length - 1, Math.max(0, -top / step));
      useTourStop.setState({ stop: Math.round(tour.progress) });
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [wide]);

  return (
    <div id="features" ref={track} className="relative">
      {wide && (
        <div className="sticky top-0 h-svh overflow-hidden" aria-hidden="true">
          {STOPS.map((s, i) => (
            <img key={s.id} src={STILLS[s.id]} alt="" className={cx('site-still absolute inset-0 size-full object-cover', i === stop && 'is-shown')} />
          ))}
          {mounted && (
            <StageBoundary>
              <Suspense fallback={null}>
                <Stage />
              </Suspense>
            </StageBoundary>
          )}
          <div className={cx('site-scrim absolute inset-0', stop > 0 && 'is-close')} />
        </div>
      )}
      <div className={cx(wide && 'pointer-events-none -mt-[100svh]')}>
        {STOPS.map((s, i) => (
          <Panel key={s.id} stop={s} first={i === 0} />
        ))}
      </div>
    </div>
  );
}

function Panel({ stop, first }: { stop: Stop; first: boolean }) {
  const t = useT();
  const id = stop.id;
  const text = (key: string) => t(`landing.tour.${id}.${key}`);
  return (
    <section id={id === 'mole' ? id : undefined} aria-labelledby={`tour-${id}`} className="relative lg:flex lg:min-h-svh lg:items-center">
      <img
        src={STILLS[id]}
        alt=""
        width={1600}
        height={1000}
        loading={first ? 'eager' : 'lazy'}
        className={cx('aspect-[5/4] w-full object-cover object-[78%_50%] lg:hidden', first && 'mt-16')}
      />
      <div className="site-wrap w-full pt-7 pb-16 lg:py-24">
        <div className="pointer-events-auto max-w-[31rem]">
          <Heading as={first ? 'h1' : 'h2'} id={`tour-${id}`} size={first ? 'hero' : 'stop'}>
            {text('title')}
          </Heading>
          <p className="mt-5 text-lg leading-relaxed text-pretty text-sand-200">{text('body')}</p>
          {id === 'proof' && <Receipts />}
          {id === 'mole' && (
            <>
              <PlantedBug />
              <button type="button" onClick={() => goToOffice('demo', 'mole')} className={buttonClass('primary', 'mt-8')}>
                {t('landing.tour.mole.cta')}
              </button>
              <p className="mt-4 text-sm text-pretty text-sand-300">{t('landing.tour.mole.note')}</p>
            </>
          )}
          {id === 'replay' && (
            <button type="button" onClick={() => goToOffice('demo')} className={buttonClass('secondary', 'mt-8')}>
              {t('landing.tour.replay.cta')}
            </button>
          )}
          {first && (
            <>
              <div className="mt-8 flex flex-wrap gap-3">
                <button type="button" onClick={() => goToOffice('demo')} className={buttonClass('primary')}>
                  {t('landing.tour.cta.demo')}
                </button>
                <a href="#install" onClick={(e) => onAnchorClick(e, 'install')} className={buttonClass('secondary')}>
                  {t('landing.tour.cta.install')}
                </a>
              </div>
              <p className="mt-6 text-sm text-sand-300">{t('landing.tour.free')}</p>
              <p className="mt-1 text-sm text-sand-300">{t('landing.tour.simulated')}</p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/** One of the demo's changes, before and after the Mole. */
function PlantedBug() {
  const t = useT();
  const rows = [
    { key: 'wrote', code: ['if (order.customerId !== req.user.id)', '  return res.status(403)'], bug: '!==' },
    { key: 'shown', code: ['if (order.customerId === req.user.id)', '  return res.status(403)'], bug: '===' },
  ];
  return (
    <dl className="mt-7 space-y-4">
      {rows.map(({ key, code, bug }) => {
        const [before, after] = code[0].split(bug);
        return (
          <div key={key}>
            <dt className="text-sm text-sand-300">{t(`landing.tour.mole.${key}`)}</dt>
            <dd className="mt-1.5 overflow-x-auto bg-shade/70 px-3 py-2 font-mono text-sm whitespace-pre text-sand-100 [font-variant-ligatures:none]">
              {before}
              <span className={key === 'shown' ? 'font-semibold text-state-error' : 'font-semibold text-state-available'}>{bug}</span>
              {after}
              {'\n'}
              {code[1]}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** The four answers the office gives about finished work, in its own colors. */
function Receipts() {
  const t = useT();
  const rows: { key: string; color: string; mark: ReactNode }[] = [
    { key: 'passed', color: 'text-state-available', mark: <path d="m5 12.5 4.5 4.5L19 7.5" /> },
    { key: 'stale', color: 'text-state-waiting', mark: <path d="M12 7v5.5l3.5 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z" /> },
    { key: 'unbacked', color: 'text-state-waiting', mark: <path d="M12 4 2.8 20h18.4L12 4Zm0 6v4.5m0 2.6v.1" /> },
    { key: 'failed', color: 'text-state-error', mark: <path d="m6.5 6.5 11 11m0-11-11 11" /> },
  ];
  return (
    <ul className="mt-7 space-y-3">
      {rows.map((r) => (
        <li key={r.key} className="flex items-center gap-3 text-base text-sand-100">
          <svg viewBox="0 0 24 24" className={cx('size-5 shrink-0', r.color)} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            {r.mark}
          </svg>
          {t(`landing.tour.proof.${r.key}`)}
        </li>
      ))}
    </ul>
  );
}
