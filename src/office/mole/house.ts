import { create } from 'zustand';

/** House lights: 1 is the normal office, 0 is dark. Read every frame by Lights.tsx. */
export const house = { level: 1 };

/** The agent alone on stage. Everything that floats over the office makes way for it. */
export const useStar = create<{ star: string | null }>()(() => ({ star: null }));
