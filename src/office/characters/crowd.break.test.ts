import { describe, expect, it } from 'vitest';
import type { AgentState } from '../../../shared/protocol.ts';
import { POI_BY_ID } from '../layout.ts';
import { NavGrid } from '../nav/grid.ts';
import { Crowd, type CrowdAgent } from './crowd.ts';

const agents = (state: AgentState): CrowdAgent[] => Array.from({ length: 10 }, (_, i) => ({ key: `a${i}`, state, deskIndex: i }));

describe('break area', () => {
  it('gathers every idle agent, lets them run in the wheel, and sends them back to work', () => {
    const crowd = new Crowd(new NavGrid());
    crowd.sync(agents('available'));
    let ran = false;
    for (let t = 0; t < 240; t += 1 / 30) {
      crowd.update(1 / 30, { animate: true, speed: 1 });
      for (const s of crowd.list()) {
        if (t > 5 && s.spot?.res?.startsWith('poi:')) expect(POI_BY_ID[s.spot.res.slice(4)].break, s.spot.res).toBe(true);
        if (s.activity === 'wheel' && s.settled) {
          ran = true;
          expect(s.seatStand).toBe(true);
        }
      }
    }
    expect(ran).toBe(true);
    crowd.sync(agents('working'));
    for (let t = 0; t < 40; t += 1 / 30) crowd.update(1 / 30, { animate: true, speed: 1 });
    for (const s of crowd.list()) expect(s).toMatchObject({ activity: 'type', seatStand: false });
  });
});
