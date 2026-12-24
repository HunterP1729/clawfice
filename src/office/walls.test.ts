import { describe, expect, it } from 'vitest';
import { BACK_WALL, DESKS, LEFT_WALL, PLACES } from './layout.ts';
import { isCutAway, wallAt } from './walls.tsx';

describe('cut-away walls', () => {
  const sides = ['back', 'left', 'front', 'right'] as const;
  const cut = (x: number, z: number) => sides.filter((s) => isCutAway(s, { x, z }));

  it('cuts only the walls between the camera and the room', () => {
    expect(cut(29, 29)).toEqual(['front', 'right']);
    expect(cut(-29, -29)).toEqual(['back', 'left']);
    expect(cut(-29, 29)).toEqual(['left', 'front']);
  });

  it('cuts nothing while the camera is in the room', () => {
    for (const d of DESKS) expect(cut(d.seat.x, d.seat.z)).toEqual([]);
  });

  it('tells what hangs on a wall from what stands in front of it', () => {
    expect(wallAt(0, BACK_WALL.z)).toBe('back');
    expect(wallAt(LEFT_WALL.x, 4)).toBe('left');
    for (const p of [PLACES.bookshelf, PLACES.fridge, PLACES.coatRack, PLACES.sofa]) expect(wallAt(p.x, p.z)).toBeNull();
  });
});
