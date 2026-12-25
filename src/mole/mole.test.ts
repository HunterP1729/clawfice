import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../data/demo.ts';
import { lineNumbers, parseDiff, plant, PLANT_KINDS, possiblePlants } from './plant.ts';
import { BREAK_MS, FRESH_ROUNDS, parseRounds, summarise, type Round } from './record.ts';
import { SAMPLES } from './samples.ts';

const added = (code: string) => possiblePlants([{ type: 'add', text: code }]).map((p) => [p.kind, p.now]);

describe('planting', () => {
  it.each([
    ['  if (n < max) go();', [['limit', '  if (n <= max) go();']]],
    ['  const x = a === b;', [['opposite', '  const x = a !== b;']]],
    ['  const ok = a && b;', [['andor', '  const ok = a || b;']]],
    ['  if (!user) return null;', [['opposite', '  if (user) return null;'], ['guard', '']]],
    ['  await save();', [['await', '  save();']]],
    ['  const next = i + 1;', [['offbyone', '  const next = i - 1;']]],
    ['  return Math.min(a, b);', [['minmax', '  return Math.max(a, b);']]],
  ])('%s', (code, expected) => expect(added(code)).toEqual(expected));

  it('leaves arrows, tags, generics, comments and limits in time alone', () => {
    for (const code of ['list.map((x) => x.id)', '<Grid items={x} />', 'const m = new Map<string, number>();', '// if (a < b) return;', 'if (now - since > WINDOW) {']) {
      expect(added(code), code).toEqual([]);
    }
  });

  it('only touches lines the agent added, and never the original', () => {
    for (const s of SAMPLES) {
      const before = structuredClone(s.lines);
      const all = possiblePlants(s.lines);
      expect(all.length, s.file).toBeGreaterThanOrEqual(3);
      for (const p of all) {
        expect(s.lines[p.original]).toEqual({ type: 'add', text: p.was });
        expect(p.at.length, p.was).toBeGreaterThan(0);
        for (const i of p.at) expect(p.lines[i].type).not.toBe('del');
        // Putting the one line back gives exactly what the agent wrote.
        const undone = [...p.lines];
        undone.splice(p.original, p.kind === 'guard' ? 0 : 1, { type: 'add', text: p.was });
        expect(undone).toEqual(s.lines);
      }
      expect(s.lines).toEqual(before);
    }
  });

  it('finds a missing check on either side of the gap', () => {
    const lines = parseDiff(' function f(a) {\n-  old();\n+  if (!a) return;\n+\n+  go(a);\n }');
    const gap = possiblePlants(lines).find((p) => p.kind === 'guard')!;
    expect(gap.at.map((i) => gap.lines[i].text.trim())).toEqual(['function f(a) {', '', 'go(a);']);
  });

  it('gets round to every kind', () => {
    const rand = mulberry32(1);
    const seen = new Set(Array.from({ length: 400 }, (_, i) => plant(SAMPLES[i % SAMPLES.length].lines, rand)?.kind));
    expect([...seen].sort()).toEqual([...PLANT_KINDS].sort());
    expect(plant(parseDiff(' nothing\n+here'), rand)).toBeNull();
  });

  it('numbers lines like the new file', () => {
    expect(lineNumbers(parseDiff(' a\n-b\n+c\n d'), 10)).toEqual([10, null, 11, 12]);
  });
});

describe('record', () => {
  const round = (ts: number, kind: Round['kind'], caught = false): Round => ({ ts, kind, caught, seconds: 9 });

  it('counts by kind, most missed first, and ignores changes left alone', () => {
    const s = summarise([round(1, 'await', true), round(2, null), round(3, 'guard'), round(4, 'guard', true)]);
    expect(s.all).toEqual({ caught: 2, of: 3 });
    expect(s.kinds).toEqual([
      { kind: 'guard', caught: 1, of: 2 },
      { kind: 'await', caught: 1, of: 1 },
    ]);
  });

  it('tells the start of a sitting from later on, and a break starts over', () => {
    const first = Array.from({ length: FRESH_ROUNDS + 2 }, (_, i) => round(i, 'limit', i < FRESH_ROUNDS));
    const s = summarise([...first, round(BREAK_MS * 2, 'limit', true)]);
    expect(s.fresh).toEqual({ caught: FRESH_ROUNDS + 1, of: FRESH_ROUNDS + 1 });
    expect(s.later).toEqual({ caught: 0, of: 2 });
  });

  it('survives bad storage', () => {
    expect(parseRounds('x')).toEqual([]);
    expect(parseRounds([null, 1, {}, { ts: 1, kind: 'nope', caught: true, seconds: 1 }, round(1, 'await'), round(2, null)])).toHaveLength(2);
  });
});
