/** Notices that nobody was looking for a while, and says what was missed. */
import { useOfficeStore } from '../state/store.ts';
import { activeReplay, reportSince } from './replay.ts';

export const AWAY_MS = 10 * 60_000;
export const LAST_SEEN_KEY = 'agent-office-3d:lastSeen:v1';
const BEAT_MS = 20_000;

function readLastSeen(): number | null {
  try {
    const n = Number(localStorage.getItem(LAST_SEEN_KEY));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function writeLastSeen(ts: number): void {
  try {
    localStorage.setItem(LAST_SEEN_KEY, String(ts));
  } catch {
    // storage unavailable (private mode): no card, the Replay button still works
  }
}

/** Epoch ms since when nobody was looking, when that is long enough to matter. */
export function awaySince(lastSeen: number | null, now: number): number | null {
  return lastSeen !== null && now - lastSeen >= AWAY_MS ? lastSeen : null;
}

async function check(): Promise<void> {
  const from = awaySince(readLastSeen(), Date.now());
  writeLastSeen(Date.now());
  if (from === null || activeReplay()) return;
  const { mode } = useOfficeStore.getState().connection;
  const { plan, since } = await reportSince(from);
  const st = useOfficeStore.getState();
  if (!plan || activeReplay() || st.connection.mode !== mode) return;
  st.setAway({ from, summary: plan.summary, missingUntil: since !== undefined && since > from ? since : undefined, simulated: mode === 'demo' });
}

/** Watch the tab. Returns a function that stops watching. */
export function watchAway(): () => void {
  if (document.visibilityState === 'visible') void check();
  // Also catches a laptop that slept with the office on screen.
  const beat = setInterval(() => {
    if (document.visibilityState === 'visible') void check();
  }, BEAT_MS);
  const onVisibility = () => {
    if (document.visibilityState === 'visible') void check();
    else writeLastSeen(Date.now());
  };
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    clearInterval(beat);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
