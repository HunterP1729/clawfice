import { expect, it } from 'vitest';
import { CAP, MARK, STACK_ROWS, STACK_WIDTH, WORDMARK } from './logo.ts';

it('both rows of the wall sign fill the same width', () => {
  for (const row of STACK_ROWS) {
    const pts = row.flatMap((g) => g.outlines.flat());
    expect(Math.min(...pts.map((p) => p[0]))).toBeCloseTo(0);
    expect(Math.max(...pts.map((p) => p[0]))).toBeCloseTo(STACK_WIDTH);
    for (const [, y] of pts) expect(y >= 0 && y <= CAP).toBe(true);
  }
});

it('draws valid paths', () => {
  expect(WORDMARK.path + MARK.claw).not.toContain('NaN');
});
