import { describe, expect, it } from 'vitest';
import type { AgentState } from '../../../shared/protocol.ts';
import { STAGE } from '../mole/stage.ts';
import { NavGrid } from '../nav/grid.ts';
import { Crowd, type CrowdAgent } from './crowd.ts';

const grid = new NavGrid();
const agent = (state: AgentState): CrowdAgent => ({ key: 'a', state, deskIndex: 0 });
const run = (crowd: Crowd, seconds: number, animate = true) => {
  for (let t = 0; t < seconds; t += 1 / 30) crowd.update(1 / 30, { animate, speed: 1 });
};

describe('Crowd scenes', () => {
  it('has a stage that can be walked to', () => {
    expect(grid.isWalkable(STAGE.x, STAGE.z)).toBe(true);
  });

  it.each(['working', 'available', 'waiting', 'done'] as const)('holds an agent that is %s on stage, then lets it go', (state) => {
    const crowd = new Crowd(grid);
    crowd.sync([agent('working')]);
    run(crowd, 2);
    expect(crowd.perform('a', STAGE, 'bow')).toBe(true);
    const a = crowd.get('a')!;
    crowd.sync([agent(state)]);
    run(crowd, 5);
    expect(a).toMatchObject({ x: STAGE.x, z: STAGE.z, sit: 0, activity: 'bow', phase: 'idle' });
    crowd.dismiss('a');
    run(crowd, 25);
    expect(a.stage).toBeNull();
    expect(a.activity).not.toBe('bow');
    expect(Math.hypot(a.x - STAGE.x, a.z - STAGE.z)).toBeGreaterThan(1);
  });

  it('works without animations, and lets an agent leave', () => {
    const crowd = new Crowd(grid);
    crowd.sync([agent('working')]);
    run(crowd, 1, false);
    crowd.perform('a', STAGE, 'unmasked');
    run(crowd, 1, false);
    expect(crowd.get('a')).toMatchObject({ x: STAGE.x, activity: 'unmasked' });
    crowd.sync([]);
    run(crowd, 1, false);
    expect(crowd.get('a')).toBeUndefined();
    expect(crowd.perform('a', STAGE, 'bow')).toBe(false);
  });
});
