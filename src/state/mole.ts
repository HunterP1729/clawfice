/**
 * The Mole (demo mode only for now): the change being read, what was planted in it, and how the
 * last one ended. The planted copy lives here and nowhere else; nothing is sent anywhere.
 */
import { create } from 'zustand';
import type { AgentSnapshot, ReviewItem } from '../../shared/protocol.ts';
import { plant, type Plant } from '../mole/plant.ts';
import { MAX_ROUNDS, parseRounds, type Round } from '../mole/record.ts';
import { SAMPLES, type Sample } from '../mole/samples.ts';
import { useReviewed } from './reviewed.ts';
import { useOfficeStore } from './store.ts';

const KEY = 'clawfice:mole:v1';
/** Share of the changes the Mole touches in the demo, and the most it leaves alone in a row. */
export const PLANT_RATE = 0.5;
const MAX_QUIET = 2;

export interface Reading {
  item: ReviewItem;
  sample: Sample;
  plant: Plant | null;
  openedAt: number;
  /** The Mole is out: what is on screen is what the agent wrote. */
  revealed: boolean;
}

export interface Verdict {
  outcome: 'missed' | 'caught' | 'clean';
  item: ReviewItem;
  sample: Sample;
  plant: Plant | null;
  /** The agent that played the Mole. */
  moleKey: string | null;
  moleName: string;
}

interface MoleStore {
  enabled: boolean;
  rounds: Round[];
  reading: Reading | null;
  verdict: Verdict | null;
  setEnabled: (on: boolean) => void;
  open: (item: ReviewItem, rand?: () => number) => void;
  close: () => void;
  approve: () => void;
  /** Point at a line. True when the Mole did that. */
  flag: (line: number) => boolean;
  dismiss: () => void;
  forget: () => void;
  /** Leaving the page or switching the data source. */
  reset: () => void;
}

/** Changes handed out so far: the same work always shows the same change. */
let given = new Map<string, { sample: Sample; plant: Plant | null; revealed: boolean }>();
let quiet = 0;

function load(): { enabled: boolean; rounds: Round[] } {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { enabled?: unknown; rounds?: unknown } | null;
    return { enabled: raw?.enabled === true, rounds: parseRounds(raw?.rounds) };
  } catch {
    return { enabled: false, rounds: [] };
  }
}

function save({ enabled, rounds }: { enabled: boolean; rounds: Round[] }): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ enabled, rounds }));
  } catch {
    // Storage unavailable (private mode): remembered until the page closes.
  }
}

/** Someone who is here and, if possible, did not write this change. */
export function pickMole(agents: readonly AgentSnapshot[], author: string, rand: () => number = Math.random): AgentSnapshot | null {
  const here = agents.filter((a) => a.state !== 'disconnected');
  const mains = here.filter((a) => a.kind === 'main');
  const others = mains.filter((a) => a.key !== author);
  const list = [others, mains, here].find((l) => l.length > 0);
  return list ? list[Math.min(list.length - 1, Math.floor(rand() * list.length))] : null;
}

function nextSample(item: ReviewItem): Sample {
  const mine = SAMPLES.filter((s) => s.by === item.sessionId);
  const list = mine.length > 0 ? mine : SAMPLES;
  const used = [...given.values()].map((g) => g.sample);
  const times = (s: Sample) => used.filter((u) => u === s).length;
  return [...list].sort((a, b) => times(a) - times(b))[0];
}

export const useMole = create<MoleStore>()((set, get) => {
  /** The round is over: write it down and bring out the Mole. */
  const end = (outcome: Verdict['outcome'], reading: Reading) => {
    const { item, sample, openedAt } = reading;
    const planted = outcome === 'clean' ? null : reading.plant;
    const mole = planted ? pickMole(Object.values(useOfficeStore.getState().agents), item.agentKey) : null;
    const now = Date.now();
    const round: Round = { ts: now, kind: planted?.kind ?? null, caught: outcome === 'caught', seconds: Math.round((now - openedAt) / 1000) };
    const rounds = get().enabled ? [...get().rounds, round].slice(-MAX_ROUNDS) : get().rounds;
    const known = given.get(item.id);
    if (known) known.revealed = true;
    save({ enabled: get().enabled, rounds });
    set({ rounds, reading: null, verdict: { outcome, item, sample, plant: planted, moleKey: mole?.key ?? null, moleName: mole?.name ?? '' } });
  };

  return {
    ...load(),
    reading: null,
    verdict: null,
    setEnabled: (enabled) => {
      save({ enabled, rounds: get().rounds });
      // Off means gone, also from the screen.
      set(enabled ? { enabled } : { enabled, reading: null, verdict: null });
    },
    open: (item, rand = Math.random) => {
      let known = given.get(item.id);
      if (!known) {
        known = { sample: nextSample(item), plant: null, revealed: !get().enabled };
        if (get().enabled) {
          if (quiet >= MAX_QUIET || rand() < PLANT_RATE) known.plant = plant(known.sample.lines, rand);
          quiet = known.plant ? 0 : quiet + 1;
        }
        given.set(item.id, known);
      }
      set({ reading: { item, ...known, openedAt: Date.now() }, verdict: null });
    },
    close: () => set({ reading: null }),
    approve: () => {
      const { reading, enabled } = get();
      if (!reading) return;
      useReviewed.getState().mark(reading.item);
      // Read before, or nobody is playing: nothing to tell.
      if (reading.revealed || !enabled) set({ reading: null });
      else end(reading.plant ? 'missed' : 'clean', reading);
    },
    flag: (line) => {
      const { reading, enabled } = get();
      if (!reading || reading.revealed || !enabled || !reading.plant?.at.includes(line)) return false;
      end('caught', reading);
      return true;
    },
    dismiss: () => set({ verdict: null }),
    forget: () => {
      save({ enabled: get().enabled, rounds: [] });
      set({ rounds: [] });
    },
    reset: () => {
      given = new Map();
      quiet = 0;
      set({ reading: null, verdict: null });
    },
  };
});

/** What is on screen: the planted copy only while the Mole is playing and not found out yet. */
export function shownPlant(reading: Reading, enabled: boolean): Plant | null {
  return enabled && !reading.revealed ? reading.plant : null;
}
