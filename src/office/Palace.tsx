/**
 * Around the office on the landing page: the whole room is a model on a stone table, in the hall of
 * a desert palace. Never lit by the scene: light and shade are painted into the vertices once, so
 * the hall costs two draws and no shadows.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Mood } from './atmosphere/mood.ts';
import { concretePattern, TILE } from './concrete.ts';
import { SLAB } from './layout.ts';
import { canvasTexture } from './textures.ts';

type V3 = [number, number, number];
type Shade = (x: number, y: number, z: number) => number;

/** Underside of the office floor, where the table begins. */
const TOP = -SLAB.thickness;
const GROUND = -15;
/** The two visible walls stand at x = -WALL and z = -WALL. */
const WALL = 31;
const REACH = 78;

const TINT: Record<Mood, { hall: string; light: string; glow: number; beam: number }> = {
  day: { hall: '#f0b87e', light: '#ff9d3a', glow: 1.7, beam: 0.11 },
  sunset: { hall: '#c9773f', light: '#ff9348', glow: 1.45, beam: 0.13 },
  night: { hall: '#555766', light: '#9fb8f5', glow: 0.8, beam: 0.06 },
};

const smooth = THREE.MathUtils.smoothstep;
/** The hall is brightest near the ground and disappears into the dark above. */
const hall: Shade = (_x, y) => (0.45 + 0.55 * smooth(y, GROUND, GROUND + 5)) * (1 - 0.86 * smooth(y, -6, 20));

/** A four-sided face, split into a grid so that the shading can change across it. */
function face(a: V3, b: V3, c: V3, d: V3, cols: number, rows: number, light: number, shade: Shade, tile = TILE * 1.6): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const [A, B, C, D] = [a, b, c, d].map((p) => new THREE.Vector3(...p));
  const n = B.clone().sub(A).cross(D.clone().sub(A));
  const [ax, ay, az] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      p.lerpVectors(A, B, i / cols).lerp(q.lerpVectors(D, C, i / cols), j / rows);
      pos.push(p.x, p.y, p.z);
      uv.push(...(ay > Math.max(ax, az) ? [p.x / tile, p.z / tile] : ax > az ? [p.z / tile, p.y / tile] : [p.x / tile, p.y / tile]));
      const s = light * shade(p.x, p.y, p.z);
      color.push(s, s, s);
      if (i < cols && j < rows) {
        const k = j * (cols + 1) + i;
        index.push(k, k + 1, k + cols + 2, k, k + cols + 2, k + cols + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  return g;
}

interface Block {
  x: number;
  z: number;
  /** Bottom, top. */
  y: [number, number];
  /** Half width and half depth at the bottom, and at the top if they differ. */
  low: [number, number];
  high?: [number, number];
}

/** The three sides of a block that the camera can see: front (+z), right (+x) and top. */
function block({ x, z, y: [y0, y1], low, high = low }: Block, shade: Shade, [front, right, top]: V3 = [0.5, 0.17, 0.62]): THREE.BufferGeometry[] {
  const [w, d] = low;
  const [W, D] = high;
  const rows = Math.max(1, Math.ceil((y1 - y0) / 2.5));
  return [
    face([x - w, y0, z + d], [x + w, y0, z + d], [x + W, y1, z + D], [x - W, y1, z + D], 1, rows, front, shade),
    face([x + w, y0, z + d], [x + w, y0, z - d], [x + W, y1, z - D], [x + W, y1, z + D], 1, rows, right, shade),
    face([x - W, y1, z + D], [x + W, y1, z + D], [x + W, y1, z - D], [x - W, y1, z - D], 10, 10, top, shade),
  ];
}

/* The table: a thick top on a stepped block, on two walls that lean outwards. */
const HALF: [number, number] = [18.5, 14.5];
const TABLE: Block[] = [
  { x: 0, z: 0, y: [TOP - 1.5, TOP], low: HALF },
  { x: 0, z: 0, y: [TOP - 2.5, TOP - 1.5], low: [HALF[0] - 2.4, HALF[1] - 2.4] },
  { x: -10, z: 0, y: [GROUND + 1.2, TOP - 2.5], low: [2, 10.5], high: [4.6, 11.4] },
  { x: 10, z: 0, y: [GROUND + 1.2, TOP - 2.5], low: [2, 10.5], high: [4.6, 11.4] },
];
const STEPS: Block[] = [
  { x: 0, z: 0, y: [GROUND, GROUND + 0.6], low: [23, 19] },
  { x: 0, z: 0, y: [GROUND + 0.6, GROUND + 1.2], low: [20.5, 16.5] },
];

/** Distance from the middle of the table, 1 at its edge. */
const across = (x: number, z: number) => Math.max(Math.abs(x) / HALF[0], Math.abs(z) / HALF[1]);
/** Dark beside the office, where it stands on the stone. */
const beside: Shade = (x, _y, z) => {
  const gap = Math.max(Math.abs(x) - SLAB.maxX, Math.abs(z) - SLAB.maxZ, 0);
  return 0.35 + 0.65 * smooth(gap, 0, 2.6);
};
/** Light falls on the hall in long bars between the pillars; the table stands in its own shade. */
const ground: Shade = (x, _y, z) => {
  const under = 0.22 + 0.78 * smooth(across(x, z), 0.75, 1.5);
  const far = 1 - 0.7 * smooth(Math.hypot(x, z), 26, 70);
  return under * far;
};

/** Leaning pillars along both walls, with a slit of daylight in every gap. */
const PITCH = 10;
const SUN_DISC = { z: -13.5, y: -3.2, r: 5.4 };

function hallGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(face([-WALL, GROUND, REACH], [REACH, GROUND, REACH], [REACH, GROUND, -WALL], [-WALL, GROUND, -WALL], 72, 72, 0.4, ground, TILE * 3));
  parts.push(face([-WALL, GROUND, -WALL], [REACH, GROUND, -WALL], [REACH, 34, -WALL], [-WALL, 34, -WALL], 1, 24, 0.26, hall));
  parts.push(face([-WALL, GROUND, REACH], [-WALL, GROUND, -WALL], [-WALL, 34, -WALL], [-WALL, 34, REACH], 1, 24, 0.12, hall));
  for (let i = 0; i < 12; i++) {
    const at = -WALL + 7 + i * PITCH;
    parts.push(...block({ x: at, z: -WALL + 0.7, y: [GROUND, 34], low: [2.8, 1.9], high: [2.2, 0.7] }, hall));
    // The sun disc takes the place of two pillars.
    if (Math.abs(at - SUN_DISC.z) > 10) parts.push(...block({ x: -WALL + 0.7, z: at, y: [GROUND, 34], low: [1.9, 2.8], high: [0.7, 2.2] }, hall));
  }
  // A low plinth ties the pillars together.
  parts.push(...block({ x: 24, z: -WALL + 3, y: [GROUND, GROUND + 1.4], low: [55, 1.2] }, hall));
  parts.push(...block({ x: -WALL + 3, z: 24, y: [GROUND, GROUND + 1.4], low: [1.2, 55] }, hall));
  for (const s of STEPS) parts.push(...block(s, ground, [0.4, 0.16, 0.5]));
  TABLE.forEach((b, i) => parts.push(...block(b, i === 0 ? beside : (_x, y) => 0.35 + 0.65 * smooth(y, GROUND, TOP), i === 0 ? [0.2, 0.07, 0.27] : [0.12, 0.045, 0.2])));
  const all = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return all;
}

/** Everything that shines: slits, the sun disc and its rings. */
function lightGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const even: Shade = (_x, y) => 1 - 0.75 * smooth(y, -4, 18);
  for (let i = 0; i < 11; i++) {
    // Close to the pillar on the far side, or the near one would hide it.
    const at = -WALL + 7 + i * PITCH + 3.4;
    const [a, b] = [at - 0.35, at + 0.35];
    const z = -WALL + 0.05;
    parts.push(face([a, GROUND + 3, z], [b, GROUND + 3, z], [b, 26, z], [a, 26, z], 1, 14, 1, even));
    if (Math.abs(at - SUN_DISC.z) > 10) parts.push(face([z, GROUND + 3, b], [z, GROUND + 3, a], [z, 26, a], [z, 26, b], 1, 14, 1, even));
  }
  const disc = (inner: number, outer: number, level: number, x: number) => {
    const g = new THREE.RingGeometry(inner, outer, 72).rotateY(Math.PI / 2).translate(x, SUN_DISC.y, SUN_DISC.z);
    g.deleteAttribute('normal');
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(level), 3));
    return g;
  };
  parts.push(disc(0, SUN_DISC.r, 1, -WALL + 0.06), disc(SUN_DISC.r + 0.9, SUN_DISC.r + 1.15, 0.5, -WALL + 0.06), disc(SUN_DISC.r + 2, SUN_DISC.r + 2.15, 0.28, -WALL + 0.06));
  const all = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return all;
}

/** Sunlight in the air: a broad shaft from high above down to the table, and one from the disc. */
function beamGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const sheet = (a: V3, b: V3, drop: V3) => {
    const c: V3 = [b[0] + drop[0], b[1] + drop[1], b[2] + drop[2]];
    const d: V3 = [a[0] + drop[0], a[1] + drop[1], a[2] + drop[2]];
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    uv.push(0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0);
  };
  for (let i = 0; i < 6; i++) {
    const z = -20 + i * 2.6;
    sheet([-29, 30, z], [-14, 30, z - 8], [17, -30.4, 8]);
  }
  for (let i = -3; i <= 3; i++) {
    const h = Math.sqrt(SUN_DISC.r ** 2 - (i * 1.6) ** 2);
    const z = SUN_DISC.z + i * 1.6;
    sheet([-WALL + 0.2, SUN_DISC.y + h, z], [-WALL + 0.2, SUN_DISC.y - h, z], [15, -9, 7]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

const beamFade = () =>
  canvasTexture('palace-beam', 64, 128, (ctx, w, h) => {
    const down = ctx.createLinearGradient(0, 0, 0, h);
    down.addColorStop(0, 'rgba(255,255,255,1)');
    down.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = down;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'destination-in';
    const across = ctx.createLinearGradient(0, 0, w, 0);
    across.addColorStop(0, 'rgba(0,0,0,0)');
    across.addColorStop(0.35, 'rgba(0,0,0,1)');
    across.addColorStop(0.65, 'rgba(0,0,0,1)');
    across.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = across;
    ctx.fillRect(0, 0, w, h);
  });

export function Palace({ mood }: { mood: Mood }) {
  const t = TINT[mood];
  const [stone, lights, beams] = useMemo(() => [hallGeometry(), lightGeometry(), beamGeometry()], []);
  useEffect(() => () => [stone, lights, beams].forEach((g) => g.dispose()), [stone, lights, beams]);
  return (
    <group name="palace">
      <mesh geometry={stone}>
        <meshBasicMaterial map={concretePattern()} color={t.hall} vertexColors side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={lights}>
        <meshBasicMaterial color={new THREE.Color(t.light).multiplyScalar(t.glow)} vertexColors side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={beams} renderOrder={5}>
        <meshBasicMaterial map={beamFade()} color={t.light} transparent opacity={t.beam} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}
