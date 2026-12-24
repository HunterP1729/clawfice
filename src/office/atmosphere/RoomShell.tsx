/**
 * The front and right walls, the low stand-ins for walls that are cut away (see ../walls.tsx),
 * and the roof, which is only there while the camera is inside (first person, agent's eyes).
 */
import { useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { DOOR, FLOOR, WALL } from '../layout.ts';
import { PALETTE } from '../materials.ts';
import { skyTexture } from '../textures.ts';
import { LOW_WALL, OnWall, type WallSide } from '../walls.tsx';
import type { Mood } from './mood.ts';

const H = WALL.height;
const T = WALL.thickness;
const W = FLOOR.maxX - FLOOR.minX;
const D = FLOOR.maxZ - FLOOR.minZ;
const PANEL: Record<Mood, string> = { day: '#fff6e6', sunset: '#ffd9a8', night: '#8a6a48' };
const CEILING: Record<Mood, string> = { day: '#8f887c', sunset: '#5c4038', night: '#10131f' };
const PANELS = [-9.5, -3.2, 3.2, 9.5].flatMap((x) => [-5.5, 0.8, 6.2].map((z): [number, number] => [x, z]));

export function RoomShell({ mood, glow }: { mood: Mood; glow: number }) {
  const roof = useRef<THREE.Group>(null);
  return (
    <group name="room-shell">
      <Facing side="front">
        <OnWall side="front">
          <Body height={H} width={W} color={PALETTE.wall} />
          <WindowRow windows={[-8.5, -2.8, 2.8, 8.5]} mood={mood} glow={glow} />
        </OnWall>
      </Facing>
      <Facing side="right">
        <OnWall side="right">
          <Body height={H} width={D} color={PALETTE.wallSage} />
          <WindowRow windows={[1.8, 5.8]} mood={mood} glow={glow} />
        </OnWall>
      </Facing>
      <LowWall side="front" color={PALETTE.wall} />
      <LowWall side="right" color={PALETTE.wallSage} />
      <LowWall side="back" color={PALETTE.wall} />
      <LowWall side="left" color={PALETTE.wallSage} />
      <RoofSwitch roof={roof} />
      <group ref={roof} name="roof" visible={false}>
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
    </group>
  );
}

function RoofSwitch({ roof }: { roof: RefObject<THREE.Group | null> }) {
  useFrame(({ camera }) => {
    if (roof.current) roof.current.visible = camera.position.y < H;
  });
  return null;
}

const PLACE: Record<WallSide, { at: [number, number, number]; yaw: number; width: number }> = {
  back: { at: [0, 0, FLOOR.minZ], yaw: 0, width: W },
  front: { at: [0, 0, FLOOR.maxZ], yaw: Math.PI, width: W },
  left: { at: [FLOOR.minX, 0, 0], yaw: Math.PI / 2, width: D },
  right: { at: [FLOOR.maxX, 0, 0], yaw: -Math.PI / 2, width: D },
};

/** Local space of a wall: +z points into the room, x runs along the wall. */
function Facing({ side, children }: { side: WallSide; children: ReactNode }) {
  const p = PLACE[side];
  return (
    <group name={`${side}-wall`} position={p.at} rotation={[0, p.yaw, 0]}>
      {children}
    </group>
  );
}

function LowWall({ side, color }: { side: WallSide; color: string }) {
  const { width } = PLACE[side];
  // The left wall leaves its doorway open (x runs against z there).
  const half = width / 2;
  const door = [-DOOR.z - DOOR.width / 2, -DOOR.z + DOOR.width / 2];
  const runs = side === 'left' ? [[-half, door[0]], [door[1], half]] : [[-half, half]];
  return (
    <Facing side={side}>
      <OnWall side={side} cut>
        {runs.map(([a, b]) => (
          <Body key={a} height={LOW_WALL} width={b - a} x={(a + b) / 2} color={color} overlap={runs.length === 1} />
        ))}
      </OnWall>
    </Facing>
  );
}

function Body({ height, width, color, x = 0, overlap = true }: { height: number; width: number; color: string; x?: number; overlap?: boolean }) {
  // Reaches over the corners so the four walls close.
  const w = overlap ? width + T * 2 : width;
  return (
    <group position={[x, 0, 0]}>
      <mesh position={[0, height / 2, -T / 2]} receiveShadow>
        <boxGeometry args={[w, height, T]} />
        <meshStandardMaterial color={color} roughness={0.92} />
      </mesh>
      <mesh position={[0, height + 0.025, -T / 2]}>
        <boxGeometry args={[w + 0.04, 0.05, T + 0.04]} />
        <meshStandardMaterial color={PALETTE.graphite} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.045, 0.012]}>
        <planeGeometry args={[width, 0.09]} />
        <meshStandardMaterial color={PALETTE.graphiteSoft} />
      </mesh>
    </group>
  );
}

function WindowRow({ windows, mood, glow }: { windows: number[]; mood: Mood; glow: number }) {
  const sky = useMemo(() => skyTexture(mood), [mood]);
  const bright = glow > 1 && mood !== 'night' ? 1.25 : 1;
  return (
    <>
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
