/**
 * Cut-away walls. Seen from above, a wall that stands between the camera and the room is cut to
 * knee height, with everything that hangs on it, so it never hides anyone. Turn the view and it
 * grows back. Inside the room (first person) all four are always full height.
 */
import { useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { FLOOR } from './layout.ts';

export type WallSide = 'back' | 'left' | 'front' | 'right';

/** Height of a wall that is cut away. */
export const LOW_WALL = 0.45;

/** True while the wall stands between a camera at `p` and the room. */
export function isCutAway(side: WallSide, p: { x: number; z: number }): boolean {
  switch (side) {
    case 'back':
      return p.z < FLOOR.minZ;
    case 'left':
      return p.x < FLOOR.minX;
    case 'front':
      return p.z > FLOOR.maxZ;
    case 'right':
      return p.x > FLOOR.maxX;
  }
}

/** Which of the two furnished walls a part at (x, z) belongs to, if any. */
export function wallAt(x: number, z: number): 'back' | 'left' | null {
  if (z < FLOOR.minZ + 0.1) return 'back';
  if (x < FLOOR.minX + 0.2) return 'left';
  return null;
}

/** Shows its children while the wall is full height, or (`cut`) while it is cut away. */
export function OnWall({ side, cut = false, children }: { side: WallSide; cut?: boolean; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    if (ref.current) ref.current.visible = isCutAway(side, camera.position) === cut;
  });
  return <group ref={ref}>{children}</group>;
}
