/**
 * Performance read-out, only with `?perf=1` in the address: frame rate, slow frames, what is
 * drawn per frame, render resolution and which graphics chip the browser picked.
 */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

export const perfEnabled = (): boolean => typeof location !== 'undefined' && new URLSearchParams(location.search).get('perf') === '1';

export interface PerfSample {
  fps: number;
  /** 95th percentile frame time (ms). */
  p95: number;
  calls: number;
  triangles: number;
  width: number;
  height: number;
  gpu: string;
}

function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

export function PerfOverlay() {
  const gl = useThree((s) => s.gl);
  const box = useRef<HTMLDivElement | null>(null);
  const times = useRef<number[]>([]);
  const last = useRef(0);
  const shown = useRef(0);
  const frames = useRef(0);

  useEffect(() => {
    // Effects draw in several passes: count the whole frame, not just the last pass.
    gl.info.autoReset = false;
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;top:56px;left:8px;z-index:60;padding:6px 10px;background:#000c;color:#7d7;font:12px/1.5 monospace;white-space:pre;pointer-events:none;border-radius:6px';
    gl.domElement.parentElement?.appendChild(el);
    box.current = el;
    return () => {
      gl.info.autoReset = true;
      el.remove();
    };
  }, [gl]);

  useFrame(() => {
    const now = performance.now();
    if (last.current) times.current.push(now - last.current);
    last.current = now;
    frames.current++;
    if (now - shown.current > 1000 && times.current.length > 1) {
      const sorted = [...times.current].sort((a, b) => a - b);
      const total = sorted.reduce((a, b) => a + b, 0);
      const c = gl.domElement;
      const sample: PerfSample = {
        fps: Math.round((sorted.length / total) * 10_000) / 10,
        p95: Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10,
        calls: Math.round(gl.info.render.calls / frames.current),
        triangles: Math.round(gl.info.render.triangles / frames.current),
        width: c.width,
        height: c.height,
        gpu: gpuName(gl.getContext()),
      };
      (window as unknown as { __perf?: PerfSample }).__perf = sample;
      if (box.current) box.current.textContent = `${sample.fps} fps · p95 ${sample.p95} ms\n${sample.calls} draws · ${Math.round(sample.triangles / 1000)}k triangles\n${sample.width}×${sample.height}\n${sample.gpu}`;
      gl.info.reset();
      frames.current = 0;
      times.current = [];
      shown.current = now;
    }
  }, -2);

  return null;
}
