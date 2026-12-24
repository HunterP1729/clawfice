/**
 * Break area (front-left corner): the parts that move or carry text. A neon sign on the wall, its name on the floor and
 * a person-sized hamster wheel that turns while an agent runs in it. The couches, ping-pong
 * table and arcades are static furniture; placements come from layout.ts.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { translate } from '../../i18n/index.ts';
import { useOfficeStore } from '../../state/store.ts';
import { LEFT_WALL, PLACES } from '../layout.ts';
import { PALETTE } from '../materials.ts';
import { animationsOn, animSpeed, useScene } from '../runtime.ts';
import { canvasTexture, SANS } from '../textures.ts';
import { OnWall } from '../walls.tsx';

export function BreakArea() {
  return (
    <group name="break-area">
      <OnWall side="left">
        <Sign />
      </OnWall>
      <FloorName />
      <HamsterWheel />
    </group>
  );
}

function Sign() {
  const locale = useOfficeStore((s) => s.settings.locale);
  const b = PLACES.breakSign;
  const texture = useMemo(
    () =>
      canvasTexture(
        `break-sign-${locale}`,
        1024,
        320,
        (ctx, w, h) => {
          ctx.fillStyle = '#1b201d';
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = '#ff9ec7';
          ctx.lineWidth = 12;
          ctx.strokeRect(22, 22, w - 44, h - 44);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `700 124px ${SANS}`;
          ctx.fillStyle = '#ffd9e8';
          ctx.shadowColor = '#ff5c9d';
          ctx.shadowBlur = 28;
          ctx.fillText(translate(locale, 'office.break'), w / 2, h / 2 + 6, w - 110);
        },
        { text: true, anisotropy: 8 },
      ),
    [locale],
  );
  return (
    <group position={[LEFT_WALL.x, b.y, b.z]}>
      <mesh position={[0.025, 0, 0]}>
        <boxGeometry args={[0.05, b.h + 0.08, b.w + 0.08]} />
        <meshStandardMaterial color={PALETTE.charcoal} roughness={0.6} />
      </mesh>
      <mesh position={[0.053, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[b.w, b.h]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** The area's name on the floor: the wall sign can be behind the sidebar. */
function FloorName() {
  const locale = useOfficeStore((s) => s.settings.locale);
  const f = PLACES.breakFloorName;
  const texture = useMemo(
    () =>
      canvasTexture(
        `break-floor-${locale}`,
        1024,
        220,
        (ctx, w, h) => {
          ctx.clearRect(0, 0, w, h);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `700 150px ${SANS}`;
          ctx.fillStyle = '#fff3e6';
          ctx.fillText(translate(locale, 'office.break'), w / 2, h / 2 + 8, w - 20);
        },
        { text: true, anisotropy: 8 },
      ),
    [locale],
  );
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[f.x, 0.012, f.z]} receiveShadow>
      <planeGeometry args={[f.w, (f.w * 220) / 1024]} />
      <meshStandardMaterial map={texture} transparent depthWrite={false} roughness={0.9} polygonOffset polygonOffsetFactor={-4} />
    </mesh>
  );
}

const RUNGS = 26;
/** Radians per second at full speed. */
const WHEEL_SPEED = 2.3;

function HamsterWheel() {
  const { crowd } = useScene();
  const w = PLACES.hamsterWheel;
  const wheel = useRef<THREE.Group>(null);
  const speed = useRef(0);

  const rungs = useMemo(() => {
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.2, 0.03, w.d - 0.1),
      new THREE.MeshStandardMaterial({ color: PALETTE.oakLight, roughness: 0.7 }),
      RUNGS,
    );
    const o = new THREE.Object3D();
    for (let i = 0; i < RUNGS; i++) {
      const a = (i / RUNGS) * Math.PI * 2;
      o.position.set(Math.cos(a) * w.r, Math.sin(a) * w.r, 0);
      o.rotation.z = a + Math.PI / 2;
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.castShadow = true;
    return mesh;
  }, [w.d, w.r]);
  useEffect(
    () => () => {
      rungs.geometry.dispose();
      (rungs.material as THREE.Material).dispose();
      rungs.dispose();
    },
    [rungs],
  );

  useFrame((_, delta) => {
    if (!wheel.current || !animationsOn()) return;
    const key = crowd.reservedBy('poi:hamster-wheel');
    const runner = key ? crowd.get(key) : undefined;
    const running = runner?.settled && runner.activity === 'wheel';
    const dt = Math.min(delta, 0.1) * animSpeed();
    // Coasts to a stop after the runner gets off.
    speed.current += ((running ? WHEEL_SPEED : 0) - speed.current) * Math.min(1, dt * (running ? 3 : 1));
    // The runner faces +x, so the floor under them moves towards -x.
    wheel.current.rotation.z -= speed.current * dt;
  });

  const back = -w.d / 2;
  const front = w.d / 2;
  const leg = Math.hypot(w.hub, 0.75);
  return (
    <group position={[w.x, 0, w.z]}>
      <group ref={wheel} position={[0, w.hub, 0]}>
        <primitive object={rungs} />
        {[back, front].map((z) => (
          <mesh key={z} position={[0, 0, z]} castShadow>
            <torusGeometry args={[w.r, 0.045, 10, 56]} />
            <meshStandardMaterial color={PALETTE.mustard} roughness={0.45} />
          </mesh>
        ))}
        {/* Spokes only at the back: the front is open to step in. */}
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[0, 0, back]} rotation={[0, 0, (i * Math.PI) / 3]}>
            <boxGeometry args={[w.r * 2, 0.05, 0.03]} />
            <meshStandardMaterial color={PALETTE.mustard} roughness={0.45} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, w.hub, back - 0.05]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.1, 0.1, 0.14, 18]} />
        <meshStandardMaterial color={PALETTE.graphite} roughness={0.5} />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 0.375, w.hub / 2, back - 0.08]} rotation={[0, 0, s * Math.atan2(0.75, w.hub)]} castShadow>
            <boxGeometry args={[0.07, leg, 0.05]} />
            <meshStandardMaterial color={PALETTE.graphite} roughness={0.5} />
          </mesh>
          <mesh position={[s * 0.75, 0.03, 0]} castShadow>
            <boxGeometry args={[0.1, 0.06, w.d + 0.2]} />
            <meshStandardMaterial color={PALETTE.graphite} roughness={0.5} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
