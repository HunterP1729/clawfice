/** What the user caught and missed, kept in this browser. */
import { PLANT_KINDS, type PlantKind } from './plant.ts';

export interface Round {
  /** Epoch ms of the decision. */
  ts: number;
  /** What was planted, or null when the change was left alone. */
  kind: PlantKind | null;
  caught: boolean;
  /** Seconds from opening the change to the decision. */
  seconds: number;
}

export interface Tally {
  caught: number;
  of: number;
}

export interface Summary {
  all: Tally;
  /** Only kinds that came up, most missed first. */
  kinds: (Tally & { kind: PlantKind })[];
  /** The first few changes of a sitting, and the ones after that. */
  fresh: Tally;
  later: Tally;
}

export const MAX_ROUNDS = 300;
/** A longer break than this starts a new sitting. */
export const BREAK_MS = 20 * 60_000;
export const FRESH_ROUNDS = 5;

export function summarise(rounds: readonly Round[]): Summary {
  const none = (): Tally => ({ caught: 0, of: 0 });
  const out = { all: none(), fresh: none(), later: none() };
  const kinds = new Map<PlantKind, Tally>();
  let place = 0;
  rounds.forEach((r, i) => {
    place = i > 0 && r.ts - rounds[i - 1].ts <= BREAK_MS ? place + 1 : 1;
    if (!r.kind) return;
    const kind = kinds.get(r.kind) ?? none();
    kinds.set(r.kind, kind);
    for (const t of [out.all, kind, place <= FRESH_ROUNDS ? out.fresh : out.later]) {
      t.of++;
      if (r.caught) t.caught++;
    }
  });
  const missed = (t: Tally) => t.of - t.caught;
  return { ...out, kinds: [...kinds].map(([kind, t]) => ({ kind, ...t })).sort((a, b) => missed(b) - missed(a) || b.of - a.of) };
}

/** Accept only what we would have written ourselves. */
export function parseRounds(raw: unknown): Round[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is Round => {
      if (!r || typeof r !== 'object') return false;
      const { ts, kind, caught, seconds } = r as Record<string, unknown>;
      return Number.isFinite(ts) && Number.isFinite(seconds) && typeof caught === 'boolean' && (kind === null || PLANT_KINDS.includes(kind as PlantKind));
    })
    .slice(-MAX_ROUNDS);
}
