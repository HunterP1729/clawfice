/**
 * Mood that costs almost nothing per frame: baked contact shadows, additive light pools and
 * cones under the lamps, window beams with drifting dust. No extra lights or render passes.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DESK, FLOOR, HANGING_LAMPS, LEFT_WALL, LEFT_WALL_OPENINGS, OBSTACLES, PLACES } from '../layout.ts';
import { animationsOn, animSpeed, useScene } from '../runtime.ts';
import { canvasTexture, softDotTexture } from '../textures.ts';
import { mulberry32 } from '../util/random.ts';
import { MOODS, type Mood } from './mood.ts';

export function Atmosphere({ mood }: { mood: Mood }) {
  const { config } = useScene();
  return (
    <group name="atmosphere">
      <ContactShadows />
      <LampGlow strength={MOODS[mood].lamps} cones={config.pointLights} />
      {config.shadows && <WindowBeams mood={mood} />}
    </group>
  );
}

const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0];

/* ----------------------------- contact shadows ----------------------------- */

const PX = 40; // per meter

function contactTexture(): THREE.CanvasTexture {
  const w = (FLOOR.maxX - FLOOR.minX) * PX;
  const h = (FLOOR.maxZ - FLOOR.minZ) * PX;
  return canvasTexture('contact-shadows', w, h, (ctx) => {
    // Only the blurred shadow lands on the canvas: the shapes themselves are drawn off to the side.
    const off = w * 2;
    ctx.shadowColor = 'rgba(20,10,5,0.75)';
    ctx.shadowOffsetX = off;
    ctx.shadowBlur = 0.3 * PX;
    ctx.fillStyle = '#000';
    for (const o of OBSTACLES) {
      if (o.tag.startsWith('glass')) continue;
      ctx.fillRect((o.minX - FLOOR.minX) * PX - off, (o.minZ - FLOOR.minZ) * PX, (o.maxX - o.minX) * PX, (o.maxZ - o.minZ) * PX);
    }
    // where the walls meet the floor
    ctx.shadowBlur = 0.6 * PX;
    ctx.fillRect(-off, -0.2 * PX, w, 0.3 * PX);
    ctx.fillRect(-off - 0.2 * PX, 0, 0.3 * PX, h);
    ctx.fillRect(-off, h - 0.1 * PX, w, 0.3 * PX);
    ctx.fillRect(w - off - 0.1 * PX, 0, 0.3 * PX, h);
  });
}

function ContactShadows() {
  const map = useMemo(contactTexture, []);
  return (
    <mesh rotation={FLAT} position={[0, 0.0095, 0]} renderOrder={1}>
      <planeGeometry args={[FLOOR.maxX - FLOOR.minX, FLOOR.maxZ - FLOOR.minZ]} />
      <meshBasicMaterial map={map} transparent opacity={0.55} depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
    </mesh>
  );
}

/* --------------------------------- lamps ----------------------------------- */

interface Pool {
  x: number;
  y: number;
  z: number;
  r: number;
  color: string;
  power: number;
}

const WARM = '#ffb469';
const POOLS: Pool[] = [
  ...HANGING_LAMPS.flatMap((l): Pool[] => {
    const r = l.kind === 'linear' ? 2.6 : 1.9;
    const under = l.kind === 'dome' ? [{ x: l.x, y: DESK.height + 0.012, z: l.z, r: 0.75, color: WARM, power: 0.35 }] : [];
    return [{ x: l.x, y: 0.014, z: l.z, r, color: WARM, power: 0.3 }, ...under];
  }),
  { x: PLACES.floorLamp.x, y: 0.014, z: PLACES.floorLamp.z, r: 2.2, color: WARM, power: 0.5 },
  { x: PLACES.ideaHologram.x, y: 0.014, z: PLACES.ideaHologram.z, r: 1.9, color: '#3fc8ff', power: 0.4 },
  { x: LEFT_WALL.x + 0.7, y: 0.014, z: PLACES.breakSign.z, r: 1.7, color: '#ff5c9d', power: 0.4 },
  { x: PLACES.arcades[0].x + 0.9, y: 0.014, z: 7.8, r: 1.3, color: '#7a6bff', power: 0.4 },
  { x: PLACES.logo.x, y: 0.014, z: -7.7, r: 2.4, color: WARM, power: 0.4 },
];

function LampGlow({ strength, cones }: { strength: number; cones: boolean }) {
  const pools = useMemo(() => {
    const mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: softDotTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3 }),
      POOLS.length,
    );
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    // Squeezed where needed so no glow hangs past the edge of the floor.
    POOLS.forEach((p, i) => {
      mesh.setMatrixAt(i, m.makeScale(Math.min(p.r, FLOOR.maxX - Math.abs(p.x)), 1, Math.min(p.r, FLOOR.maxZ - Math.abs(p.z))).setPosition(p.x, p.y, p.z));
      mesh.setColorAt(i, c.set(p.color).multiplyScalar(p.power));
    });
    mesh.renderOrder = 2;
    return mesh;
  }, []);
  const cone = useMemo(() => {
    const lamps = HANGING_LAMPS.filter((l) => l.kind !== 'linear');
    const g = new THREE.CylinderGeometry(0.2, 0.95, 1.5, 24, 1, true);
    const fade = canvasTexture('cone-fade', 4, 128, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(255,255,255,0.8)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    });
    const mat = new THREE.MeshBasicMaterial({ map: fade, color: WARM, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const mesh = new THREE.InstancedMesh(g, mat, lamps.length);
    const m = new THREE.Matrix4();
    lamps.forEach((l, i) => mesh.setMatrixAt(i, m.makeTranslation(l.x, 1.42, l.z)));
    mesh.renderOrder = 6;
    return mesh;
  }, []);
  useEffect(
    () => () => {
      for (const m of [pools, cone]) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
        m.dispose();
      }
    },
    [pools, cone],
  );
  useEffect(() => {
    (pools.material as THREE.MeshBasicMaterial).opacity = strength;
    (cone.material as THREE.MeshBasicMaterial).opacity = strength * 0.12;
  }, [pools, cone, strength]);
  return (
    <group name="lamp-glow">
      <primitive object={pools} />
      {cones && <primitive object={cone} />}
    </group>
  );
}

/* ------------------------------ window beams ------------------------------- */

const SLICES = 9;
const DUST = 110;

/** Light from the lounge window down to the floor, along the direction of the sun. */
function WindowBeams({ mood }: { mood: Mood }) {
  const { beam, sun } = MOODS[mood];
  const win = LEFT_WALL_OPENINGS.find((o) => o.kind === 'window');
  const dust = useRef<THREE.Points>(null);

  const { sheets, motes, seeds } = useMemo(() => {
    const o = win!;
    const [sx, sy, sz] = sun.at;
    /** Where the light through window point (y, z) is after falling a share k of the way down. */
    const ray = (y: number, z: number, k: number): [number, number, number] => [LEFT_WALL.x + (sx / -sy) * y * k, y * (1 - k), z - (sz / sy) * y * k];
    const pos: number[] = [];
    const uv: number[] = [];
    for (let i = 0; i < SLICES; i++) {
      const z = o.from + ((i + 0.5) / SLICES) * (o.to - o.from);
      const [a, b, c, d] = [ray(o.bottom, z, 0), ray(o.top, z, 0), ray(o.top, z, 1), ray(o.bottom, z, 1)];
      pos.push(...a, ...d, ...c, ...a, ...c, ...b);
      uv.push(0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));

    const rng = mulberry32(12);
    const p = new Float32Array(DUST * 3);
    for (let i = 0; i < DUST; i++) p.set(ray(o.bottom + rng() * (o.top - o.bottom), o.from + rng() * (o.to - o.from), rng() * 0.95), i * 3);
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(p.slice(), 3));
    return { sheets: g, motes: mg, seeds: p };
  }, [sun, win]);
  useEffect(
    () => () => {
      sheets.dispose();
      motes.dispose();
    },
    [sheets, motes],
  );

  const fade = useMemo(
    () =>
      canvasTexture('beam-fade', 32, 128, (ctx, w, h) => {
        // v = 1 (canvas top) is the floor end of the beam.
        const along = ctx.createLinearGradient(0, h, 0, 0);
        along.addColorStop(0, 'rgba(255,255,255,1)');
        along.addColorStop(1, 'rgba(255,255,255,0.1)');
        ctx.fillStyle = along;
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'destination-in';
        const across = ctx.createLinearGradient(0, 0, w, 0);
        across.addColorStop(0, 'rgba(0,0,0,0)');
        across.addColorStop(0.3, 'rgba(0,0,0,1)');
        across.addColorStop(0.7, 'rgba(0,0,0,1)');
        across.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = across;
        ctx.fillRect(0, 0, w, h);
      }),
    [],
  );

  const time = useRef(0);
  useFrame((_, delta) => {
    const pts = dust.current;
    if (!pts) return;
    pts.visible = animationsOn();
    if (!pts.visible) return;
    time.current += Math.min(delta, 0.1) * animSpeed();
    const t = time.current;
    const a = pts.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < DUST; i++) {
      a.setXYZ(i, seeds[i * 3] + Math.sin(t * 0.13 + i) * 0.35, seeds[i * 3 + 1] + Math.sin(t * 0.21 + i * 1.7) * 0.18, seeds[i * 3 + 2] + Math.cos(t * 0.11 + i * 2.3) * 0.35);
    }
    a.needsUpdate = true;
  });

  return (
    <group name="window-beams">
      <mesh geometry={sheets} renderOrder={6}>
        <meshBasicMaterial map={fade} color={beam.color} transparent opacity={beam.opacity} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
      </mesh>
      <points ref={dust} geometry={motes} renderOrder={7} frustumCulled={false}>
        <pointsMaterial map={softDotTexture()} color={beam.color} size={3} sizeAttenuation={false} transparent opacity={Math.min(0.6, beam.opacity * 7)} depthWrite={false} blending={THREE.AdditiveBlending} />
      </points>
    </group>
  );
}
