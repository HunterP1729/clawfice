/**
 * Clawfice logo, drawn from plain polygons (no font). Brutalist: heavy slabs, square corners,
 * narrow slits. The C is a claw closing on a lit office window; the W is three talons.
 * The page draws it as SVG, the office extrudes the same shapes in concrete.
 */
export type Point = readonly [number, number];

interface Glyph {
  width: number;
  /** Outline, y up, cap height 10. */
  outline: readonly Point[];
  hole?: readonly Point[];
}

export const CAP = 10;
const GAP = 1.2;

const C: Glyph = { width: 8, outline: [[0, 0], [8, 0], [8, 3.9], [6.2, 2.7], [2.9, 2.7], [2.9, 7.3], [6.2, 7.3], [8, 6.1], [8, 10], [0, 10]] };
const GLYPHS: Record<string, Glyph> = {
  C,
  L: { width: 6.5, outline: [[0, 0], [6.5, 0], [6.5, 2.9], [2.9, 2.9], [2.9, 10], [0, 10]] },
  A: {
    width: 8,
    outline: [[0, 0], [2.9, 0], [2.9, 2.6], [5.1, 2.6], [5.1, 0], [8, 0], [8, 10], [0, 10]],
    hole: [[2.9, 5.2], [2.9, 7.4], [5.1, 7.4], [5.1, 5.2]],
  },
  W: { width: 11, outline: [[0, 0], [11, 0], [11, 8.2], [8.1, 10], [8.1, 2.9], [6.95, 2.9], [6.95, 8.2], [4.05, 10], [4.05, 2.9], [2.9, 2.9], [2.9, 8.2], [0, 10]] },
  F: { width: 7, outline: [[0, 0], [2.9, 0], [2.9, 3.4], [6, 3.4], [6, 6], [2.9, 6], [2.9, 7.2], [7, 7.2], [7, 10], [0, 10]] },
  I: { width: 3, outline: [[0, 0], [3, 0], [3, 10], [0, 10]] },
  E: { width: 7, outline: [[0, 0], [7, 0], [7, 2.6], [2.9, 2.6], [2.9, 3.8], [6, 3.8], [6, 6.2], [2.9, 6.2], [2.9, 7.4], [7, 7.4], [7, 10], [0, 10]] },
};

export interface PlacedGlyph {
  outline: Point[];
  hole?: Point[];
}

function glyphsOf(word: string): Glyph[] {
  return [...word].map((ch) => GLYPHS[ch]);
}

function wordWidth(word: string): number {
  return glyphsOf(word).reduce((n, g) => n + g.width, 0) + GAP * (word.length - 1);
}

/** Letters of a word placed side by side; with `justify`, stretched to that total width. */
export function setWord(word: string, justify?: number): { glyphs: PlacedGlyph[]; width: number } {
  const width = justify ?? wordWidth(word);
  const gaps = GAP * (word.length - 1);
  const k = (width - gaps) / (wordWidth(word) - gaps);
  let x = 0;
  const glyphs = glyphsOf(word).map((g) => {
    const place = (pts: readonly Point[]): Point[] => pts.map(([px, py]) => [x + px * k, py]);
    const placed = { outline: place(g.outline), hole: g.hole && place(g.hole) };
    x += g.width * k + GAP;
    return placed;
  });
  return { glyphs, width };
}

/** The wall version: two rows of equal width. */
export const STACK_WIDTH = wordWidth('CLAW');
export const STACK_ROWS = ['CLAW', 'FICE'].map((w) => setWord(w, STACK_WIDTH).glyphs);

const round = (n: number) => Math.round(n * 100) / 100;

/** SVG path (y down) of the one-line wordmark. */
export const WORDMARK = (() => {
  const { glyphs, width } = setWord('CLAWFICE');
  const sub = (pts: readonly Point[]) => `M${pts.map(([x, y]) => `${round(x)} ${round(CAP - y)}`).join('L')}Z`;
  return { width: round(width), height: CAP, path: glyphs.map((g) => sub(g.outline) + (g.hole ? sub(g.hole) : '')).join('') };
})();

/** The symbol on a 64 × 64 grid: the claw and the window it holds. */
export const MARK = { claw: 'M4 4H60V26L47 19H20V45H47L60 38V60H4Z', window: 'M27 26H39V38H27Z' } as const;
