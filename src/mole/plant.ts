/**
 * The Mole plants one mistake in a copy of a change, before the user reads it. Simple text rules,
 * no AI. The input is never modified: the planted copy only ever exists on the review screen.
 */

export type PlantKind = 'limit' | 'opposite' | 'andor' | 'guard' | 'await' | 'offbyone' | 'minmax';
export const PLANT_KINDS: readonly PlantKind[] = ['limit', 'opposite', 'andor', 'guard', 'await', 'offbyone', 'minmax'];

export interface Line {
  type: 'same' | 'add' | 'del';
  text: string;
}

export interface Plant {
  kind: PlantKind;
  /** The change with the mistake in it. */
  lines: Line[];
  /** Lines of the copy that count as the right place. A removed line is found next to its gap. */
  at: number[];
  /** Where the line stands in the original. */
  original: number;
  was: string;
  /** Empty when the line was taken out. */
  now: string;
}

interface Rule {
  kind: PlantKind;
  find: RegExp;
  /** Undefined: take the whole line out. */
  put?: (match: string) => string;
  /** Not in lines like these. */
  except?: RegExp;
}

const OTHER_LIMIT: Record<string, string> = { '<': '<=', '<=': '<', '>': '>=', '>=': '>' };

/** A limit in time that is off by a millisecond is no mistake worth finding. */
const TIME = /\b(?:now|age|since|expiresAt|sentAt)\b/;

/** Operators need a space on both sides, which leaves arrows, tags and generics alone. */
const RULES: readonly Rule[] = [
  { kind: 'limit', find: /(?<=\s)(?:<=|>=|<|>)(?=\s)/, put: (m) => OTHER_LIMIT[m], except: TIME },
  { kind: 'opposite', find: /(?<=\s)[!=]==(?=\s)/, put: (m) => (m === '===' ? '!==' : '===') },
  { kind: 'opposite', find: /(?<=\bif \()!(?=\w)/, put: () => '' },
  { kind: 'andor', find: /(?<=\s)(?:&&|\|\|)(?=\s)/, put: (m) => (m === '&&' ? '||' : '&&') },
  { kind: 'guard', find: /^\s*if \(.+\) (?:return|throw)\b.*;$/ },
  { kind: 'await', find: /\bawait (?=\w)/, put: () => '' },
  { kind: 'offbyone', find: /(?<=\w )[+-](?= 1\b)/, put: (m) => (m === '+' ? '-' : '+') },
  { kind: 'minmax', find: /\bMath\.(?:min|max)(?=\()/, put: (m) => (m === 'Math.min' ? 'Math.max' : 'Math.min') },
];

/** The gap itself can't be pointed at: the nearest line of code on either side can. */
function aroundGap(lines: readonly Line[], gap: number): number[] {
  const code = (l: Line) => l.type !== 'del' && l.text.trim() !== '';
  const before = lines.findLastIndex((l, i) => i < gap && code(l));
  const after = lines.findIndex((l, i) => i >= gap && code(l));
  return lines.map((_, i) => i).filter((i) => lines[i].type !== 'del' && i >= (before < 0 ? gap : before) && i <= (after < 0 ? gap : after));
}

/** Every mistake that could be planted: one line each, and only in lines the agent added. */
export function possiblePlants(lines: readonly Line[]): Plant[] {
  const out: Plant[] = [];
  lines.forEach((line, i) => {
    if (line.type !== 'add' || /^\s*(?:\/\/|\/?\*)/.test(line.text)) return;
    for (const { kind, find, put, except } of RULES) {
      if (!find.test(line.text) || except?.test(line.text)) continue;
      const copy = [...lines];
      if (put) {
        const now = line.text.replace(find, put);
        copy[i] = { type: 'add', text: now };
        out.push({ kind, lines: copy, at: [i], original: i, was: line.text, now });
      } else {
        copy.splice(i, 1);
        out.push({ kind, lines: copy, at: aroundGap(copy, i), original: i, was: line.text, now: '' });
      }
    }
  });
  return out;
}

/** One of them. Kinds are drawn first, so a common one does not crowd out the rest. */
export function plant(lines: readonly Line[], rand: () => number = Math.random): Plant | null {
  const all = possiblePlants(lines);
  const pick = <T>(list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
  if (all.length === 0) return null;
  const kind = pick(PLANT_KINDS.filter((k) => all.some((p) => p.kind === k)));
  return pick(all.filter((p) => p.kind === kind));
}

/** Line numbers of the new file; removed lines have none. */
export function lineNumbers(lines: readonly Line[], from: number): (number | null)[] {
  let n = from;
  return lines.map((l) => (l.type === 'del' ? null : n++));
}

/** From the text of a diff: `+` added, `-` removed, anything else unchanged. */
export function parseDiff(text: string): Line[] {
  return text
    .replace(/^\n|\n\s*$/g, '')
    .split('\n')
    .map((l) => ({ type: l[0] === '+' ? 'add' : l[0] === '-' ? 'del' : 'same', text: l.slice(1) }));
}
