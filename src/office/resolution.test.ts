import { describe, expect, it } from 'vitest';
import { initialScale, MIN_SCALE, nextScale, PATIENCE, PATIENCE_AFTER_FAIL, renderDpr, type ScaleState } from './resolution.ts';
import { isSoftwareName } from './webgl.ts';

const run = (s: ScaleState, ms: number, times: number) => {
  for (let i = 0; i < times; i++) s = nextScale(s, ms);
  return s;
};

describe('render resolution', () => {
  it('caps the pixels on dense screens and never exceeds the screen density', () => {
    const dpr = renderDpr(1440, 900, 2, 2, 3_200_000, 1);
    expect(1440 * 900 * dpr * dpr).toBeLessThan(3_300_000);
    expect(renderDpr(800, 600, 1, 2, 3_200_000, 1)).toBe(1);
  });

  it('steps down while frames are slow, but not below the minimum', () => {
    expect(nextScale(initialScale(), 25).scale).toBeCloseTo(0.85);
    expect(run(initialScale(), 60, 20).scale).toBe(MIN_SCALE);
  });

  it('waits for a good stretch before stepping up, and longer after a failed try', () => {
    let s = nextScale(initialScale(), 25);
    s = run(s, 16.7, PATIENCE - 1);
    expect(s.scale).toBeCloseTo(0.85);
    s = nextScale(s, 16.7);
    expect(s.scale).toBe(1);
    s = nextScale(s, 25);
    expect(s.patience).toBe(PATIENCE_AFTER_FAIL);
    expect(run(s, 16.7, PATIENCE_AFTER_FAIL - 1).scale).toBeCloseTo(0.85);
  });
});

describe('isSoftwareName', () => {
  it.each([
    ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', true],
    ['ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)', true],
    ['ANGLE (AMD, AMD Radeon(TM) 890M Graphics Direct3D11)', false],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU Direct3D11)', false],
  ])('%s', (name, expected) => expect(isSoftwareName(name)).toBe(expected));
});
