/**
 * Render resolution: capped per quality level, then adapted to what the machine can keep up with.
 * Pure functions (tested); AdaptiveResolution.tsx applies them.
 */

export const MIN_SCALE = 0.55;
/** Frame times (ms, median over a window): slower steps down; at or under the other is fine. */
export const SLOW_MS = 21;
export const OK_MS = 17.6;
/** Good windows in a row before trying a sharper step, and after a failed try. */
export const PATIENCE = 6;
export const PATIENCE_AFTER_FAIL = 40;

export function renderDpr(width: number, height: number, deviceDpr: number, maxDpr: number, maxPixels: number, scale: number): number {
  const cap = Math.sqrt(maxPixels / Math.max(1, width * height));
  const dpr = Math.min(deviceDpr || 1, maxDpr, cap) * scale;
  return Math.max(0.3, Math.round(dpr * 100) / 100);
}

export interface ScaleState {
  scale: number;
  good: number;
  patience: number;
  /** The last change was a step up: falling back from it means it was too much. */
  raised: boolean;
}

export const initialScale = (): ScaleState => ({ scale: 1, good: 0, patience: PATIENCE, raised: false });

/** One decision per measuring window. Returns the same object when nothing changes. */
export function nextScale(s: ScaleState, medianMs: number): ScaleState {
  if (medianMs > SLOW_MS) {
    if (s.scale <= MIN_SCALE) return s;
    const factor = medianMs > SLOW_MS * 1.8 ? 0.7 : 0.85;
    return { scale: Math.max(MIN_SCALE, s.scale * factor), good: 0, patience: s.raised ? PATIENCE_AFTER_FAIL : s.patience, raised: false };
  }
  if (medianMs > OK_MS || s.scale >= 1) return s.good ? { ...s, good: 0 } : s;
  if (s.good + 1 < s.patience) return { ...s, good: s.good + 1 };
  return { scale: Math.min(1, s.scale / 0.85), good: 0, patience: s.patience, raised: true };
}
