/**
 * Wall-mounted textured decor: posters, the meeting room TV
 * and a wall clock showing the real local time.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { LEFT_WALL, PLACES } from '../layout.ts';
import { PALETTE } from '../materials.ts';
import { clockFaceTexture, posterTexture, tvTexture } from '../textures.ts';
import { OnWall } from '../walls.tsx';
import { POSTERS } from './zones.ts';

export function WallDecor({ glow }: { glow: number }) {
  const mats = useMemo(() => {
    const tv = new THREE.MeshBasicMaterial({ map: tvTexture(), toneMapped: false });
    tv.color.setScalar(glow > 1 ? 1.25 : 1);
    const posters = POSTERS.map((p) => new THREE.MeshStandardMaterial({ map: posterTexture(p.variant), roughness: 0.75 }));
    const face = new THREE.MeshStandardMaterial({ map: clockFaceTexture(), roughness: 0.5, transparent: true });
    const hand = new THREE.MeshStandardMaterial({ color: PALETTE.graphite, roughness: 0.5 });
    const second = new THREE.MeshStandardMaterial({ color: PALETTE.terracotta, roughness: 0.5 });
    return { tv, posters, face, hand, second };
  }, [glow]);

  useEffect(
    () => () => {
      mats.tv.dispose();
      mats.posters.forEach((m) => m.dispose());
      mats.face.dispose();
      mats.hand.dispose();
      mats.second.dispose();
    },
    [mats],
  );

  const hourRef = useRef<THREE.Group>(null);
  const minRef = useRef<THREE.Group>(null);
  const secRef = useRef<THREE.Group>(null);
  const lastSec = useRef(-1);

  useFrame(() => {
    const now = new Date();
    const s = now.getSeconds();
    if (s === lastSec.current) return;
    lastSec.current = s;
    const m = now.getMinutes() + s / 60;
    const h = (now.getHours() % 12) + m / 60;
    // The clock faces +x; hands rotate around the x axis (clockwise as seen from the room).
    if (hourRef.current) hourRef.current.rotation.x = -(h / 12) * Math.PI * 2;
    if (minRef.current) minRef.current.rotation.x = -(m / 60) * Math.PI * 2;
    if (secRef.current) secRef.current.rotation.x = -(s / 60) * Math.PI * 2;
  });

  const wallX = LEFT_WALL.x;
  const clock = PLACES.clock;

  return (
    <group name="wall-decor">
      {POSTERS.map((p, i) => (
        <OnWall key={i} side={p.wall}>
          <mesh
            position={p.wall === 'back' ? [p.u, p.y, -9 + 0.032] : [wallX + 0.032, p.y, p.u]}
            rotation={[0, p.wall === 'back' ? 0 : Math.PI / 2, 0]}
            material={mats.posters[i]}
            receiveShadow
          >
            <planeGeometry args={[p.w, p.h]} />
          </mesh>
        </OnWall>
      ))}
      <OnWall side="left">
      <mesh position={[wallX + 0.058, PLACES.tv.y, PLACES.tv.z]} rotation={[0, Math.PI / 2, 0]} material={mats.tv}>
        <planeGeometry args={[PLACES.tv.w, PLACES.tv.h]} />
      </mesh>
      <group position={[wallX + 0.052, clock.y, clock.z]}>
        <mesh rotation={[0, Math.PI / 2, 0]} material={mats.face}>
          <circleGeometry args={[0.25, 32]} />
        </mesh>
        <group ref={hourRef} position={[0.006, 0, 0]}>
          <mesh position={[0, 0.06, 0]} material={mats.hand}>
            <boxGeometry args={[0.008, 0.13, 0.022]} />
          </mesh>
        </group>
        <group ref={minRef} position={[0.01, 0, 0]}>
          <mesh position={[0, 0.09, 0]} material={mats.hand}>
            <boxGeometry args={[0.008, 0.19, 0.014]} />
          </mesh>
        </group>
        <group ref={secRef} position={[0.014, 0, 0]}>
          <mesh position={[0, 0.08, 0]} material={mats.second}>
            <boxGeometry args={[0.006, 0.2, 0.006]} />
          </mesh>
        </group>
      </group>
      </OnWall>
    </group>
  );
}
