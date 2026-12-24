import { describe, expect, it } from 'vitest';
import { FLOOR, PLACES, SLAB } from '../layout.ts';
import { knightsTour } from '../textures.ts';
import { drift, WELLS } from './wells.ts';

const bounds = (pts: readonly (readonly [number, number])[]) => {
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
};

describe('light wells', () => {
  it('all fit in the roof without touching each other', () => {
    const all = WELLS.map(bounds);
    for (const b of all) {
      expect(b.minX).toBeGreaterThan(SLAB.minX);
      expect(b.maxX).toBeLessThan(SLAB.maxX);
      expect(b.minZ).toBeGreaterThan(SLAB.minZ);
      expect(b.maxZ).toBeLessThan(SLAB.maxZ);
    }
    all.forEach((a, i) =>
      all.slice(i + 1).forEach((b) => expect(a.maxX < b.minX || b.maxX < a.minX || a.maxZ < b.minZ || b.maxZ < a.minZ).toBe(true)),
    );
  });

  it('puts the round spot on the collab corner by day', () => {
    const [dx, dz] = drift('day');
    const b = bounds(WELLS[0]);
    expect((b.minX + b.maxX) / 2 + dx).toBeCloseTo(PLACES.collabRug.x);
    expect((b.minZ + b.maxZ) / 2 + dz).toBeCloseTo(PLACES.collabRug.z);
  });

  it('the sun always comes from the left and towards the back wall, so the sign is lit', () => {
    for (const mood of ['day', 'sunset', 'night'] as const) {
      const [dx, dz] = drift(mood);
      expect(dx).toBeGreaterThan(0);
      expect(dz).toBeLessThan(0);
      expect(dx).toBeLessThan(FLOOR.maxX / 2);
    }
  });
});

it("the knight's tour visits every square once, one knight's move at a time", () => {
  const tour = knightsTour();
  expect(new Set(tour.map(String)).size).toBe(64);
  tour.slice(1).forEach(([x, y], i) => expect(Math.abs((x - tour[i][0]) * (y - tour[i][1]))).toBe(2));
});
