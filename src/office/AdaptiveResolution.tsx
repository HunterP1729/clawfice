import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { initialScale, nextScale, renderDpr } from './resolution.ts';
import { useScene } from './runtime.ts';

const WINDOW_MS = 1500;
/** Longer gaps are a hidden tab or a stall, not the frame rate. */
const GAP_MS = 400;

/** Keeps the frame rate up by lowering the render resolution when frames take too long. */
export function AdaptiveResolution() {
  const { config } = useScene();
  const setDpr = useThree((s) => s.setDpr);
  const size = useThree((s) => s.size);
  const state = useRef(initialScale());
  const times = useRef<number[]>([]);
  const last = useRef(0);
  const since = useRef(0);

  const apply = () => setDpr(renderDpr(size.width, size.height, window.devicePixelRatio, config.dpr[1], config.maxPixels, state.current.scale));
  useEffect(apply);

  useFrame(() => {
    const now = performance.now();
    const dt = now - last.current;
    last.current = now;
    if (dt > GAP_MS && !config.software) {
      times.current = [];
      since.current = now;
      return;
    }
    times.current.push(dt);
    if (now - since.current < WINDOW_MS || times.current.length < 3) return;
    const median = times.current.sort((a, b) => a - b)[times.current.length >> 1];
    times.current = [];
    since.current = now;
    const next = nextScale(state.current, median);
    const changed = next.scale !== state.current.scale;
    state.current = next;
    if (changed) apply();
  });
  return null;
}
