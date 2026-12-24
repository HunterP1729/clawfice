/** Time of day: everything that sets the mood of the light, in one table. */
import type { Lighting } from '../../state/store.ts';

export type Mood = 'day' | 'sunset' | 'night';

export interface MoodLight {
  /** Sun (or moon) shining in through the left-wall window. */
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
  background: string;
}

export const MOODS: Record<Mood, MoodLight> = {
  day: {
    sun: { at: [-15, 13, 6], color: '#fff0d8', intensity: 3.2 },
    ambient: { color: '#fff4e6', intensity: 0.3 },
    sky: { top: '#eef3ff', bottom: '#7a6450', intensity: 1 },
    fill: { color: '#d6e4ff', intensity: 0.5 },
    environment: 0.55,
    lamps: 0.3,
    beam: { color: '#fff1d0', opacity: 0.05 },
    background: '#0a0b0a',
  },
  sunset: {
    sun: { at: [-17, 8, 5], color: '#ff9a55', intensity: 3.6 },
    ambient: { color: '#ffd9c0', intensity: 0.22 },
    sky: { top: '#d9a7b8', bottom: '#5c3f38', intensity: 0.7 },
    fill: { color: '#9fa8e8', intensity: 0.4 },
    environment: 0.4,
    lamps: 0.7,
    beam: { color: '#ffb070', opacity: 0.085 },
    background: '#0f0a0a',
  },
  night: {
    sun: { at: [-14, 12, 7], color: '#8fb0ff', intensity: 0.7 },
    ambient: { color: '#8c9cd8', intensity: 0.26 },
    sky: { top: '#5a6cb0', bottom: '#2c2530', intensity: 0.5 },
    fill: { color: '#6f86d6', intensity: 0.25 },
    environment: 0.2,
    lamps: 1,
    beam: { color: '#8fb0ff', opacity: 0.03 },
    background: '#06070d',
  },
};

/** `hour` is the local hour, 0..24. */
export function resolveMood(setting: Lighting, hour: number): Mood {
  if (setting !== 'auto') return setting;
  if (hour >= 8 && hour < 17) return 'day';
  if ((hour >= 6 && hour < 8) || (hour >= 17 && hour < 20)) return 'sunset';
  return 'night';
}
