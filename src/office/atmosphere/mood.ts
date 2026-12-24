/**
 * Time of day: everything that sets the mood of the light, in one table. The room is lit the way a
 * desert palace is: deep shade, warm light bounced off sand, and the sun only through openings.
 */
import type { Lighting } from '../../state/store.ts';

export type Mood = 'day' | 'sunset' | 'night';

export interface MoodLight {
  /** Sun (or moon), shining in through the light wells and the left-wall window. */
  sun: { at: [number, number, number]; color: string; intensity: number };
  ambient: { color: string; intensity: number };
  sky: { top: string; bottom: string; intensity: number };
  fill: { color: string; intensity: number };
  /** Reflections and soft light from the environment map. */
  environment: number;
  /** Strength of the lamps: point lights, pools and cones (0..1). */
  lamps: number;
  /** Beams through the window. */
  beam: { color: string; opacity: number };
  /** Shafts of light under the light wells. */
  shaft: { color: string; opacity: number };
  /** The roof from inside: glow of the ceiling, of the well sides, and the sky above. */
  roof: { under: string; sides: string; sky: string };
  background: string;
}

export const MOODS: Record<Mood, MoodLight> = {
  day: {
    sun: { at: [-7, 14, 4], color: '#ffdfae', intensity: 8.5 },
    ambient: { color: '#f3dcc0', intensity: 0.26 },
    sky: { top: '#f0dcc0', bottom: '#8a6c50', intensity: 0.72 },
    fill: { color: '#ffe6c8', intensity: 0.45 },
    environment: 0.3,
    lamps: 0.35,
    beam: { color: '#ffe4b8', opacity: 0.05 },
    shaft: { color: '#ffdca6', opacity: 0.07 },
    roof: { under: '#2c241a', sides: '#a5875c', sky: '#fff1d8' },
    background: '#0b0a08',
  },
  sunset: {
    sun: { at: [-12, 10, 4], color: '#ff8436', intensity: 8 },
    ambient: { color: '#e9b498', intensity: 0.3 },
    sky: { top: '#d19a80', bottom: '#6b3a26', intensity: 0.75 },
    fill: { color: '#b98fa0', intensity: 0.4 },
    environment: 0.3,
    lamps: 0.7,
    beam: { color: '#ff9a50', opacity: 0.09 },
    shaft: { color: '#ff8d42', opacity: 0.075 },
    roof: { under: '#24140c', sides: '#a04f22', sky: '#ffa55e' },
    background: '#0f0a08',
  },
  night: {
    sun: { at: [-5, 14, 5], color: '#9dbcff', intensity: 2.4 },
    ambient: { color: '#8d93b4', intensity: 0.26 },
    sky: { top: '#5f6c98', bottom: '#3a2a20', intensity: 0.5 },
    fill: { color: '#7584b8', intensity: 0.22 },
    environment: 0.18,
    lamps: 1,
    beam: { color: '#8fb0ff', opacity: 0.03 },
    shaft: { color: '#7f9fe8', opacity: 0.045 },
    roof: { under: '#0d0d12', sides: '#27304a', sky: '#5f7cc0' },
    background: '#07070a',
  },
};

/** `hour` is the local hour, 0..24. */
export function resolveMood(setting: Lighting, hour: number): Mood {
  if (setting !== 'auto') return setting;
  if (hour >= 8 && hour < 17) return 'day';
  if ((hour >= 6 && hour < 8) || (hour >= 17 && hour < 20)) return 'sunset';
  return 'night';
}
