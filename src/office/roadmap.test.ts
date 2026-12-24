import { describe, expect, it } from 'vitest';
import { roadmapLines } from './furniture/RoadmapBoard.tsx';
import { DEFAULT_MAP_ID, MAPS } from './maps/index.ts';

describe('roadmap board + maps registry', () => {
  it('only the office map is playable; the rest are roadmap entries', () => {
    expect(MAPS.filter((m) => m.status === 'available').map((m) => m.id)).toEqual([DEFAULT_MAP_ID]);
    expect(MAPS.filter((m) => m.status === 'planned').map((m) => m.id)).toEqual(['futuristic', 'house', 'spaceship']);
  });

  it('board lists Antigravity, other agents, maps and credits @vellosuite', () => {
    const lines = roadmapLines();
    expect(lines).toHaveLength(4);
    expect(lines[0].text).toContain('Antigravity');
    expect(lines[2].text).toBe('More maps: futuristic office · house · spaceship');
    expect(lines[3].credit).toContain('@vellosuite');
  });
});
