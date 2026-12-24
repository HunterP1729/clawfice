/**
 * The two walls and the ceiling the isometric view leaves out, so first person is inside a room
 * instead of on a stage. Every face looks inwards and is invisible from outside.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { fp } from '../fp/runtime.ts';
import { FLOOR, WALL } from '../layout.ts';
import { PALETTE } from '../materials.ts';
import { skyTexture } from '../textures.ts';
import type { Mood } from './mood.ts';

const H = WALL.height;
const W = FLOOR.maxX - FLOOR.minX;
const D = FLOOR.maxZ - FLOOR.minZ;
const PANEL: Record<Mood, string> = { day: '#fff6e6', sunset: '#ffd9a8', night: '#8a6a48' };
const CEILING: Record<Mood, string> = { day: '#8f887c', sunset: '#5c4038', night: '#10131f' };
const PANELS = [-9.5, -3.2, 3.2, 9.5].flatMap((x) => [-5.5, 0.8, 6.2].map((z): [number, number] => [x, z]));

export function RoomShell({ mood, glow }: { mood: Mood; glow: number }) {
  const root = useRef<THREE.Group>(null);
  useFrame(() => {
    if (root.current) root.current.visible = fp.phase !== 'off';
  });
  return (
    <group ref={root} name="room-shell" visible={false}>
      {/* front wall (z = +9), facing -z */}
      <group position={[0, 0, FLOOR.maxZ]} rotation={[0, Math.PI, 0]}>
        <WallFace width={W} color={PALETTE.wall} windows={[-8.5, -2.8, 2.8, 8.5]} mood={mood} glow={glow} />
      </group>
      {/* right wall (x = +13), facing -x */}
      <group position={[FLOOR.maxX, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <WallFace width={D} color={PALETTE.wallSage} windows={[1.8, 5.8]} mood={mood} glow={glow} />
      </group>
      <mesh position={[0, H, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color="#d8d2c6" roughness={0.95} emissive={CEILING[mood]} />
      </mesh>
      {PANELS.map(([x, z]) => (
        <mesh key={`${x}:${z}`} position={[x, H - 0.015, z]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.8, 0.5]} />
          <meshBasicMaterial color={PANEL[mood]} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

function WallFace({ width, color, windows, mood, glow }: { width: number; color: string; windows: number[]; mood: Mood; glow: number }) {
  const sky = useMemo(() => skyTexture(mood), [mood]);
  const bright = glow > 1 && mood !== 'night' ? 1.25 : 1;
  return (
    <>
      <mesh position={[0, H / 2, 0]} receiveShadow>
        <planeGeometry args={[width, H]} />
        <meshStandardMaterial color={color} roughness={0.92} />
      </mesh>
      <mesh position={[0, 0.045, 0.012]}>
        <planeGeometry args={[width, 0.09]} />
        <meshStandardMaterial color={PALETTE.graphiteSoft} />
      </mesh>
      {windows.map((x) => (
        <group key={x} position={[x, 1.65, 0]}>
          <mesh position={[0, 0, 0.01]}>
            <planeGeometry args={[2.72, 1.72]} />
            <meshStandardMaterial color={PALETTE.graphite} roughness={0.6} />
          </mesh>
          <mesh position={[0, 0, 0.02]}>
            <planeGeometry args={[2.6, 1.6]} />
            <meshBasicMaterial map={sky} toneMapped={false} color={[bright, bright, bright]} />
          </mesh>
          {[-0.65, 0.65].map((m) => (
            <mesh key={m} position={[m, 0, 0.03]}>
              <planeGeometry args={[0.04, 1.6]} />
              <meshStandardMaterial color={PALETTE.graphite} roughness={0.6} />
            </mesh>
          ))}
        </group>
      ))}
    </>
  );
}
