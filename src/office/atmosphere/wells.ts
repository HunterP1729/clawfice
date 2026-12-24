/**
 * Light wells: the openings in the roof. The sun only gets in through them, so the room rests in
 * shade and the light arrives as shafts, blades and one round spot. `x`/`z` say where the light
 * lands by day; the opening itself sits back along the sun's path.
 */
import { DESK_CLUSTERS, FLOOR, PLACES, WALL } from '../layout.ts';
import { MOODS, type Mood } from './mood.ts';

export type Pt = [x: number, z: number];

/** How far light travels sideways between the roof and the floor. */
export function drift(mood: Mood): Pt {
  const [x, y, z] = MOODS[mood].sun.at;
  return [(-x / y) * WALL.height, (-z / y) * WALL.height];
}

const [DX, DZ] = drift('day');

function rect(x: number, z: number, w: number, d: number): Pt[] {
  return [
    [x - w / 2, z - d / 2],
    [x + w / 2, z - d / 2],
    [x + w / 2, z + d / 2],
    [x - w / 2, z + d / 2],
  ];
}

function circle(x: number, z: number, r: number): Pt[] {
  return Array.from({ length: 32 }, (_, i): Pt => [x + Math.cos((i / 32) * Math.PI * 2) * r, z + Math.sin((i / 32) * Math.PI * 2) * r]);
}

const landing = (pts: Pt[]): Pt[] => pts.map(([x, z]): Pt => [x - DX, z - DZ]);
const P = PLACES;

/** Outlines of the openings, at roof height. */
export const WELLS: Pt[][] = [
  // the oculus over the collab corner
  landing(circle(P.collabRug.x, P.collabRug.z, 1.3)),
  // lounge
  landing(rect(P.coffeeTable.x, P.coffeeTable.z, 3.4, 1.7)),
  // blades across the trading desks
  ...DESK_CLUSTERS.flatMap((c) => {
    const from = c.xs[0] - 0.9;
    const to = c.xs[c.xs.length - 1] + 0.9;
    const n = c.xs.length + 1;
    return Array.from({ length: n }, (_, i) => landing(rect(from + ((to - from) * i) / (n - 1), c.cz, 0.42, 4.2)));
  }),
  // meeting table (short enough for the opening to stay within the roof) and kitchen island
  landing(rect(P.meetingTable.x + 0.2, P.meetingTable.z, 2.8, 0.6)),
  landing(rect(P.island.x, P.island.z + 0.1, 2.6, 0.5)),
  // a slot along the back wall: washes the concrete and the sign
  rect(0.9, FLOOR.minZ + 0.72, 12.4, 0.5),
];
