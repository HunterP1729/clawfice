/**
 * "Now" for everything that compares engine timestamps with the present (relative times, error
 * badges, fresh talk). It is the wall clock, except during a replay, when it is the replayed time.
 */
const wall = () => Date.now();
let source: () => number = wall;

export const clock = {
  now: (): number => source(),
};

/** Follow a virtual clock; `null` goes back to the wall clock. */
export function setClock(now: (() => number) | null): void {
  source = now ?? wall;
}
