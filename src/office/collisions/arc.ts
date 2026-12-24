export type Vec3 = [number, number, number];

/** Point at `t` (0..1) on an arc between two heads; longer links rise higher. */
export function arcPoint(a: Vec3, b: Vec3, t: number): Vec3 {
  const dist = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const lift = 0.6 + dist * 0.18;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + 4 * t * (1 - t) * lift, a[2] + (b[2] - a[2]) * t];
}

/** Links joining every agent in a chain: n agents need n-1 lines, not one per pair. */
export function linkPairs(keys: readonly string[]): [string, string][] {
  return keys.slice(1).map((k, i) => [keys[i], k]);
}
