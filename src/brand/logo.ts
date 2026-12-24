/**
 * Clawfice logo, drawn from plain polygons (no font). Brutalist mass, shaped by light: the C is a
 * block with a round chamber cut out and one slanted shaft letting the light in, so its two jaws
 * make a claw. The other letters are slabs, pillars and leaning walls, with nothing decorative.
 * The page draws it as SVG, the office extrudes the same shapes in concrete.
 */
export type Point = readonly [number, number];
type Outline = readonly Point[];

interface Glyph {
  width: number;
  /** Separate pieces, y up, cap height 10. */
  outlines: readonly Outline[];
  /** Keeps its proportions when a row is justified. */
  rigid?: boolean;
}

export const CAP = 10;
const GAP = 1.2;

/** Angle of the light shaft (radians, y up): it falls to the right, like the sun in the office. */
const SHAFT = -0.32;

/** A block of w × h with a round chamber (cx, cy, r) and a shaft of half-width s to its right side. */
function claw(w: number, h: number, cx: number, cy: number, r: number, s: number): Point[] {
  const spread = Math.asin(s / r);
  const out: Point[] = [];
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const a = SHAFT + spread + (i / steps) * (Math.PI * 2 - spread * 2);
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  /** Where a jaw's edge, parallel to the shaft, leaves the block. */
  const exit = ([x, y]: Point): Point => [w, y + (w - x) * Math.tan(SHAFT)];
  return [exit(out[0]), ...out, exit(out[steps]), [w, 0], [0, 0], [0, h], [w, h]];
}

const slab = (w: number, y0: number, y1: number): Point[] => [[0, y0], [w, y0], [w, y1], [0, y1]];

const GLYPHS: Record<string, Glyph> = {
  C: { width: 9.4, rigid: true, outlines: [claw(9.4, 10, 5.1, 5, 2.95, 1.7)] },
  L: { width: 6.4, outlines: [[[0, 0], [6.4, 0], [6.4, 2.8], [3.1, 2.8], [3.1, 10], [0, 10]]] },
  A: { width: 9.6, outlines: [[[0, 0], [3.2, 0], [4.8, 5.4], [6.4, 0], [9.6, 0], [6.5, 10], [3.1, 10]]] },
  W: { width: 13, outlines: [[[2.8, 0], [5.5, 0], [6.5, 4], [7.5, 0], [10.2, 0], [13, 10], [9.9, 10], [8.85, 5], [7.7, 10], [5.3, 10], [4.15, 5], [3.1, 10], [0, 10]]] },
  F: { width: 7, outlines: [slab(7, 7.3, 10), [[0, 0], [3, 0], [3, 3.4], [6, 3.4], [6, 6.1], [0, 6.1]]] },
  I: { width: 3, outlines: [slab(3, 0, 10)] },
  E: { width: 7, outlines: [slab(7, 0, 2.6), slab(6, 3.7, 6.3), slab(7, 7.4, 10)] },
};

export interface PlacedGlyph {
  outlines: Point[][];
}

function glyphsOf(word: string): Glyph[] {
  return [...word].map((ch) => GLYPHS[ch]);
}

function wordWidth(word: string): number {
  return glyphsOf(word).reduce((n, g) => n + g.width, 0) + GAP * (word.length - 1);
}

/** Letters of a word placed side by side; with `justify`, the slabs stretch to that total width. */
export function setWord(word: string, justify?: number): { glyphs: PlacedGlyph[]; width: number } {
  const natural = wordWidth(word);
  const width = justify ?? natural;
  const elastic = glyphsOf(word).reduce((n, g) => n + (g.rigid ? 0 : g.width), 0);
  const k = 1 + (width - natural) / elastic;
  let x = 0;
  const glyphs = glyphsOf(word).map((g) => {
    const s = g.rigid ? 1 : k;
    const left = x;
    x += g.width * s + GAP;
    return { outlines: g.outlines.map((o) => o.map(([px, py]): Point => [left + px * s, py])) };
  });
  return { glyphs, width };
}

/** The wall version: two rows of equal width. */
export const STACK_WIDTH = wordWidth('CLAW');
export const STACK_ROWS = ['CLAW', 'FICE'].map((w) => setWord(w, STACK_WIDTH).glyphs);

const round = (n: number) => Math.round(n * 100) / 100;

/** SVG path (y down) of an outline in a box of height h, shifted by (dx, dy). */
const svg = (pts: Outline, h: number, dx = 0, dy = 0) => `M${pts.map(([x, y]) => `${round(x + dx)} ${round(h - y + dy)}`).join('L')}Z`;

/** The one-line wordmark. */
export const WORDMARK = (() => {
  const { glyphs, width } = setWord('CLAWFICE');
  return { width: round(width), height: CAP, path: glyphs.flatMap((g) => g.outlines.map((o) => svg(o, CAP))).join('') };
})();

/** The symbol on a 64 × 64 grid: the claw, and the sun in its chamber. */
export const MARK = { claw: svg(claw(56, 56, 28, 28, 18.5, 10), 56, 4, 4), sun: { cx: 32, cy: 32, r: 8 } } as const;

/** Colour of the sun in the symbol. */
export const SUN = '#ffb04d';
