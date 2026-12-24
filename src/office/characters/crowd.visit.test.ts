import { describe, expect, it } from 'vitest';
import type { AgentState } from '../../../shared/protocol.ts';
import { DESKS } from '../layout.ts';
import { NavGrid } from '../nav/grid.ts';
import { Crowd, type CrowdAgent } from './crowd.ts';

const grid = new NavGrid();
const agent = (key: string, state: AgentState, deskIndex: number): CrowdAgent => ({ key, state, deskIndex });
const near = (crowd: Crowd, key: string, desk: number) => Math.hypot(crowd.get(key)!.x - DESKS[desk].seat.x, crowd.get(key)!.z - DESKS[desk].seat.z);

function office(...agents: CrowdAgent[]) {
  const crowd = new Crowd(grid);
  crowd.sync(agents);
  /** Advance until `done` (or the time is up) and return the seconds it took. */
  const until = (done: () => boolean, max = 40) => {
    let t = 0;
    for (; t < max && !done(); t += 1 / 30) crowd.update(1 / 30, { animate: true, speed: 1 });
    return t;
  };
  until(() => false, 2);
  return { crowd, until };
}

describe('Crowd visits', () => {
  it('walks to the other desk, talks facing it, and goes back to work', () => {
    const { crowd, until } = office(agent('boss', 'working', 0), agent('sub', 'working', 1));
    crowd.visit('boss', 'sub', 't1');
    expect(until(() => crowd.get('boss')!.visit?.talking === true)).toBeLessThan(15);
    const boss = crowd.get('boss')!;
    expect(boss.activity).toBe('talk');
    expect(near(crowd, 'boss', 1)).toBeLessThan(1.2);
    const toSub = Math.atan2(DESKS[1].seat.x - boss.x, DESKS[1].seat.z - boss.z);
    expect(Math.cos(boss.yaw - toSub)).toBeGreaterThan(0.95);
    expect(crowd.get('sub')!.activity).toBe('type');
    until(() => boss.seatedDesk === 0);
    expect(boss).toMatchObject({ seatedDesk: 0, activity: 'type', visit: null });
  });

  it('visits several desks in order and keeps going when its own state changes', () => {
    const { crowd, until } = office(agent('boss', 'working', 0), agent('a', 'working', 1), agent('b', 'working', 2));
    crowd.visit('boss', 'a', 't1');
    crowd.visit('boss', 'b', 't2');
    crowd.sync([agent('boss', 'available', 0), agent('a', 'working', 1), agent('b', 'working', 2)]);
    until(() => crowd.get('boss')!.visit?.talking === true);
    expect(crowd.get('boss')!.visit?.id).toBe('t1');
    until(() => crowd.get('boss')!.visit?.id === 't2' && crowd.get('boss')!.visit!.talking);
    expect(near(crowd, 'boss', 2)).toBeLessThan(1.2);
  });

  it('calls a visit off when the talk could not start in time', () => {
    const { crowd, until } = office(agent('boss', 'working', 0), agent('sub', 'working', 7));
    crowd.visit('boss', 'sub', 't1', 0.5);
    expect(crowd.get('boss')!.visit?.id).toBe('t1');
    until(() => crowd.get('boss')!.visit === null);
    expect(crowd.get('boss')!.visit).toBeNull();
    until(() => crowd.get('boss')!.seatedDesk === 0);
    expect(crowd.get('boss')).toMatchObject({ seatedDesk: 0, activity: 'type' });
  });

  it('starts over with everybody already at their desk', () => {
    const { crowd } = office(agent('boss', 'working', 0));
    crowd.restart();
    expect(crowd.list()).toHaveLength(0);
    crowd.sync([agent('next', 'working', 2)]);
    expect(near(crowd, 'next', 2)).toBeLessThan(0.5);
  });

  it('waits at the desk for a subagent that is still on its way in', () => {
    const { crowd, until } = office(agent('boss', 'working', 0));
    crowd.sync([agent('boss', 'working', 0), agent('new', 'done', 7)]);
    crowd.visit('boss', 'new', 't1');
    until(() => crowd.get('boss')!.visit?.talking === true);
    const [boss, sub] = [crowd.get('boss')!, crowd.get('new')!];
    expect(boss.visit?.talking).toBe(true);
    expect(Math.hypot(boss.x - sub.x, boss.z - sub.z)).toBeLessThan(1.8);
  });

  it('drops the visit when the walker needs the user', () => {
    const { crowd, until } = office(agent('boss', 'working', 0), agent('a', 'working', 1));
    crowd.visit('boss', 'a', 't1');
    until(() => false, 1);
    crowd.sync([agent('boss', 'waiting', 0), agent('a', 'working', 1)]);
    expect(crowd.get('boss')!.visit).toBeNull();
    until(() => crowd.get('boss')!.activity === 'tap');
    expect(near(crowd, 'boss', 0)).toBeLessThan(1.2);
  });

  it('a finished agent waits for its visitor, then leaves', () => {
    const { crowd, until } = office(agent('boss', 'working', 0), agent('a', 'done', 1));
    crowd.visit('boss', 'a', 't1');
    crowd.sync([agent('boss', 'working', 0), agent('a', 'disconnected', 1)]);
    crowd.sync([agent('boss', 'working', 0)]);
    until(() => crowd.get('boss')!.visit?.talking === true, 12);
    expect(crowd.get('boss')!.visit?.talking).toBe(true);
    expect(crowd.get('a')!.leaving).toBe(false);
    until(() => !crowd.get('a'), 40);
    expect(crowd.get('a')).toBeUndefined();
  });

  it('never keeps an agent waiting forever', () => {
    const { crowd, until } = office(agent('boss', 'working', 0), agent('a', 'working', 1), agent('b', 'working', 2), agent('c', 'working', 3), agent('d', 'working', 4));
    for (const k of ['a', 'b', 'c', 'd']) crowd.visit('boss', k, k);
    crowd.sync([agent('boss', 'working', 0)]);
    expect(until(() => crowd.size === 1, 90)).toBeLessThan(60);
    until(() => crowd.get('boss')!.seatedDesk === 0);
    expect(crowd.get('boss')!.seatedDesk).toBe(0);
  });

  it('does not walk when animations are off', () => {
    const { crowd } = office(agent('boss', 'working', 0), agent('a', 'working', 1));
    crowd.visit('boss', 'a', 't1');
    crowd.update(0.1, { animate: false, speed: 1 });
    expect(crowd.get('boss')).toMatchObject({ visit: null, seatedDesk: 0 });
    crowd.visit('boss', 'a', 't2');
    expect(crowd.get('boss')!.visit).toBeNull();
  });
});
