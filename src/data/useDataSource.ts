/**
 * Connects the global store to a data source:
 *  - 'live': WebSocket to the local Clawfice service (see live.ts)
 *  - 'demo': in-browser simulator (see demo.ts). Never touches the network.
 * Switching mode clears all agents/activity first so the two never mix.
 */
import { useEffect } from 'react';
import { useOfficeStore, type DataMode } from '../state/store.ts';
import { DemoSimulator, type DemoOptions } from './demo.ts';
import { setReplaySource } from './replay.ts';
import { awayStoryReviews } from './replayStory.ts';
import { LiveConnection, liveSocketUrl, setActiveConnection } from './live.ts';

export { liveControls } from './live.ts';

/** `demoEngine` must be a constant: a new object would restart the demo. */
export function useDataSource(mode: DataMode, demoEngine?: DemoOptions['engine']): void {
  useEffect(() => {
    const store = useOfficeStore.getState();
    store.clearAll();
    store.setConnection({
      mode,
      status: 'idle',
      attempts: 0,
      nextRetryAt: undefined,
      lastMessageAt: undefined,
      serverVersion: undefined,
      providers: [],
    });

    if (mode === 'demo') {
      const sim = new DemoSimulator({ sink: store, engine: demoEngine });
      store.setConnection({ status: 'open', providers: ['demo'], lastMessageAt: Date.now() });
      sim.start();
      setReplaySource({
        mode: 'demo',
        pause: () => sim.stop(),
        // What the story left on the review desk stays there.
        resume: () => sim.resume(awayStoryReviews(Date.now())),
      });
      return () => {
        setReplaySource(null);
        sim.dispose();
        useOfficeStore.getState().clearAll();
      };
    }

    const conn = new LiveConnection({ url: liveSocketUrl(), sink: store });
    setActiveConnection(conn);
    conn.start();
    setReplaySource({ mode: 'live', pause: () => conn.stop(), resume: () => conn.start() });

    // Coming back to the tab / network: don't wait for the backoff timer.
    const onVisible = () => {
      if (document.visibilityState === 'visible') conn.retryNow();
    };
    const onOnline = () => conn.retryNow();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      setReplaySource(null);
      conn.stop();
      setActiveConnection(null);
      useOfficeStore.getState().clearAll();
    };
  }, [mode, demoEngine]);
}
