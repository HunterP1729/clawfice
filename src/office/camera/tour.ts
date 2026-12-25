/**
 * The camera tour behind the landing page. Scrolling moves `tour.progress` from stop to stop;
 * TourRig follows it, and the light changes with the stop.
 */
import { create } from 'zustand';
import type { Mood } from '../atmosphere/mood.ts';
import { STAGE } from '../mole/stage.ts';

export interface Stop {
  id: 'overview' | 'proof' | 'clash' | 'review' | 'mole' | 'replay';
  /** What the camera looks at, in meters. */
  at: [number, number, number];
  /** Degrees around the room, and down from straight above. */
  azimuth: number;
  polar: number;
  /** Relative to the zoom that shows the whole office. */
  zoom: number;
  /** How far the subject sits right of the middle, as a part of the width: the text is on the left. */
  shift: number;
  mood: Mood;
}

export const STOPS: readonly Stop[] = [
  // From far off: the office is a model on a table in the palace (Palace.tsx). Then into it.
  { id: 'overview', at: [0, -2.5, 0], azimuth: 45, polar: 66, zoom: 0.46, shift: 0.17, mood: 'day' },
  { id: 'proof', at: [2, 0.8, -2.6], azimuth: 38, polar: 62, zoom: 2.7, shift: 0.2, mood: 'day' },
  { id: 'clash', at: [2, 0.9, -2.2], azimuth: 66, polar: 60, zoom: 2.3, shift: 0.2, mood: 'sunset' },
  { id: 'review', at: [-3.4, 0.9, -4], azimuth: 58, polar: 58, zoom: 3, shift: 0.2, mood: 'sunset' },
  // The lights are out here, and an agent bows in a spotlight (mole/MoleStage.tsx).
  { id: 'mole', at: [STAGE.x, 1, STAGE.z], azimuth: 45, polar: 62, zoom: 3.2, shift: 0.2, mood: 'night' },
  { id: 'replay', at: [0, 0.9, 0.4], azimuth: 32, polar: 64, zoom: 1.2, shift: 0.17, mood: 'night' },
];

/** Position between stops (1.5 = halfway from the second to the third). Read every frame, so not state. */
export const tour = { progress: 0 };

/** The stop being shown. Changes the light, so it changes rarely. */
export const useTourStop = create<{ stop: number }>(() => ({ stop: 0 }));

/** Rests at each stop for a while, then moves on smoothly. */
export function restAtStops(progress: number): number {
  const p = Math.min(STOPS.length - 1, Math.max(0, progress));
  const i = Math.floor(p);
  const t = Math.min(1, Math.max(0, (p - i - 0.2) / 0.6));
  return i + t * t * (3 - 2 * t);
}
