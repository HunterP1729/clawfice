/**
 * Sunlight through the roof (see wells.ts). An unseen roof with the openings cut out casts the
 * sun's shadow, so people and furniture really pass through the light. The shafts in the air are
 * drawn as thin sheets that fade on the way down.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { concreteMaterial } from '../concrete.ts';
import { FLOOR, SLAB, WALL } from '../layout.ts';
import { PALETTE } from '../materials.ts';
import { canvasTexture } from '../textures.ts';
import { MOODS, type Mood } from './mood.ts';
import { drift, WELLS } from './wells.ts';

const H = WALL.height;
/** Depth of the wells, as seen from inside. */
const DEEP = 0.75;

/** The roof with its openings, lying flat (shape y is -z). */
function roofShape(margin: number): THREE.Shape {
  const x0 = SLAB.minX - margin;
  const x1 = SLAB.maxX + margin;
  const z0 = SLAB.minZ - margin;
  const z1 = SLAB.maxZ + margin;
  const shape = new THREE.Shape([new THREE.Vector2(x0, -z0), new THREE.Vector2(x1, -z0), new THREE.Vector2(x1, -z1), new THREE.Vector2(x0, -z1)]);
  for (const w of WELLS) shape.holes.push(new THREE.Path(w.map(([x, z]) => new THREE.Vector2(x, -z))));
  return shape;
}

export function LightWells({ mood, shadows }: { mood: Mood; shadows: boolean }) {
  return (
    <group name="light-wells">
      {shadows && <SunBlocker />}
      <Shafts mood={mood} patches={!shadows} />
    </group>
  );
}

/** Never seen, only casts shadows: the roof, plus the front wall while that is cut away. */
function SunBlocker() {
  const roof = useMemo(() => new THREE.ShapeGeometry(roofShape(0)).rotateX(-Math.PI / 2), []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }), []);
  useEffect(
    () => () => {
      roof.dispose();
      mat.dispose();
    },
    [roof, mat],
  );
  return (
    <>
      <mesh geometry={roof} material={mat} position={[0, H, 0]} castShadow />
      <mesh material={mat} position={[0, H / 2, SLAB.maxZ]} castShadow>
        <planeGeometry args={[SLAB.maxX - SLAB.minX, H]} />
      </mesh>
    </>
  );
}

function Shafts({ mood, patches }: { mood: Mood; patches: boolean }) {
  const { shaft } = MOODS[mood];
  const [sheets, floor] = useMemo(() => {
    const [dx, dz] = drift(mood);
    const pos: number[] = [];
    const uv: number[] = [];
    const tint: number[] = [];
    const flat: THREE.BufferGeometry[] = [];
    for (const w of WELLS) {
      // Light stops at the floor or at the back or right wall.
      const end = w.map(([x, z]): [number, number, number] => {
        const k = Math.min(1, dz < 0 ? (FLOOR.minZ - z) / dz : 1, dx > 0 ? (FLOOR.maxX - x) / dx : 1);
        return [x + dx * k, H * (1 - k) + 0.02, z + dz * k];
      });
      // The blades stand close together: fainter, or their haze would hide the agents at the desks.
      const xs = w.map((p) => p[0]);
      const weight = Math.max(...xs) - Math.min(...xs) < 0.6 ? 0.4 : 1;
      w.forEach(([x, z], i) => {
        const j = (i + 1) % w.length;
        const [x2, z2] = w[j];
        const a = [x, H, z];
        const b = [x2, H, z2];
        pos.push(...a, ...end[i], ...end[j], ...a, ...end[j], ...b);
        uv.push(0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1);
        for (let k = 0; k < 18; k++) tint.push(weight);
      });
      if (end.every((p) => p[1] < 0.1)) flat.push(new THREE.ShapeGeometry(new THREE.Shape(end.map(([x, , z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
    return [g, flat] as const;
  }, [mood]);
  useEffect(
    () => () => {
      sheets.dispose();
      floor.forEach((g) => g.dispose());
    },
    [sheets, floor],
  );
  const fade = useMemo(
    () =>
      canvasTexture('shaft-fade', 4, 256, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.16, 'rgba(255,255,255,1)');
        g.addColorStop(1, 'rgba(255,255,255,0.12)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }),
    [],
  );
  return (
    <>
      <mesh name="shafts" geometry={sheets} renderOrder={6}>
        <meshBasicMaterial map={fade} vertexColors color={shaft.color} transparent opacity={shaft.opacity} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
      </mesh>
      {/* Low quality has no shadows, so the light on the floor is painted. */}
      {patches &&
        floor.map((g, i) => (
          <mesh key={i} geometry={g} position={[0, 0.016, 0]} renderOrder={2}>
            <meshBasicMaterial color={shaft.color} transparent opacity={shaft.opacity * 4} depthWrite={false} blending={THREE.AdditiveBlending} polygonOffset polygonOffsetFactor={-3} />
          </mesh>
        ))}
    </>
  );
}

/** The roof as seen from inside: a thick slab with glowing wells. */
export function Roof({ mood }: { mood: Mood }) {
  const { roof } = MOODS[mood];
  const geo = useMemo(() => new THREE.ExtrudeGeometry(roofShape(0), { depth: DEEP, bevelEnabled: false }).rotateX(-Math.PI / 2), []);
  const mats = useMemo(() => {
    const under = concreteMaterial(PALETTE.wall);
    under.emissive.set(roof.under);
    const sides = concreteMaterial(PALETTE.wall);
    sides.emissive.set(roof.sides);
    sides.side = THREE.DoubleSide;
    return [under, sides];
  }, [roof]);
  useEffect(() => () => geo.dispose(), [geo]);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  return (
    <>
      <mesh geometry={geo} material={mats} position={[0, H, 0]} />
      <mesh position={[0, H + DEEP, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[SLAB.maxX - SLAB.minX, SLAB.maxZ - SLAB.minZ]} />
        <meshBasicMaterial color={roof.sky} toneMapped={false} />
      </mesh>
    </>
  );
}
