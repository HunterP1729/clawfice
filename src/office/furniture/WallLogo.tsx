/**
 * The Clawfice sign on the back wall: pale block letters on dark raw concrete, lit from below by
 * a light bar under each row. The light and the shadows it throws up the slab are drawn into
 * textures once, so the sign needs no light source of its own.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAP, STACK_ROWS, STACK_WIDTH, type Point } from '../../brand/logo.ts';
import { MOODS, type Mood } from '../atmosphere/mood.ts';
import { BACK_WALL, PLACES } from '../layout.ts';
import { PALETTE } from '../materials.ts';
import { canvasTexture } from '../textures.ts';
import { mulberry32 } from '../util/random.ts';

const L = PLACES.logo;
/** Meters per logo unit. */
const U = L.letters / STACK_WIDTH;
const SLAB = 0.1;
const DEPTH = 0.15;
/** Space for the light bar under each row, in logo units. */
const BAR = 1.9;
const ROW = CAP + BAR;
const LIGHT = '#ffc27a';
/** Baseline of each row, relative to the sign's center (logo units). */
const BASE = STACK_ROWS.map((_, i) => (STACK_ROWS.length / 2 - i - 1) * ROW + BAR * 0.75);

function lettersGeometry(): THREE.BufferGeometry {
  const toShape = (pts: Point[]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const parts = STACK_ROWS.flatMap((row, i) =>
    row.flatMap((g) => g.outlines).map((outline) => {
      const shape = toShape(outline);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: DEPTH / U, bevelEnabled: false });
      // v follows the height within the row: the light fades from the feet of the letters up.
      const p = geo.attributes.position;
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let k = 0; k < p.count; k++) uv.setXY(k, 0.5, p.getY(k) / CAP);
      return geo.translate(-STACK_WIDTH / 2, BASE[i], 0);
    }),
  );
  // Extruded shapes come with two groups, faces (0) and sides (1). Keep them: the sides are darker,
  // so the letters stand out.
  const groups: [number, number, number][] = [];
  let offset = 0;
  for (const g of parts) {
    for (const { start, count, materialIndex } of g.groups) groups.push([offset + start, count, materialIndex ?? 0]);
    offset += g.attributes.position.count;
  }
  const merged = mergeGeometries(parts)!;
  for (const g of groups) merged.addGroup(...g);
  parts.forEach((g) => g.dispose());
  return merged.scale(U, U, U);
}

/** Cast concrete: mottled grey, board joints and tie holes. */
function concreteTexture(): THREE.CanvasTexture {
  return canvasTexture('logo-concrete', 1024, 560, (ctx, w, h) => {
    const rng = mulberry32(41);
    ctx.fillStyle = '#8d8a84';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = rng() < 0.5 ? `rgba(255,255,255,${rng() * 0.05})` : `rgba(0,0,0,${rng() * 0.07})`;
      const r = 1 + rng() * rng() * 34;
      ctx.beginPath();
      ctx.ellipse(rng() * w, rng() * h, r * 1.8, r, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let i = 1; i < 6; i++) ctx.fillRect(0, (i * h) / 6, w, 2);
    for (const x of [0.04, 0.96]) {
      for (const y of [0.09, 0.91]) {
        ctx.beginPath();
        ctx.arc(x * w, y * h, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

/** Light climbing the slab from each bar, blocked by the letters standing in front of it. */
function uplightTexture(): THREE.CanvasTexture {
  const w = 1024;
  const px = w / (L.w / U); // canvas pixels per logo unit
  const h = Math.round((L.h / U) * px);
  return canvasTexture('logo-uplight', w, h, (ctx) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    STACK_ROWS.forEach((row, i) => {
      const foot = h / 2 - (BASE[i] - BAR * 0.5) * px;
      const top = foot - (ROW - 0.2) * px;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, top, w, foot - top);
      ctx.clip();
      const g = ctx.createLinearGradient(0, foot, 0, top);
      g.addColorStop(0, '#fff');
      g.addColorStop(0.25, '#9a9a9a');
      g.addColorStop(0.7, '#303030');
      g.addColorStop(1, '#000');
      ctx.fillStyle = g;
      ctx.fillRect(0, top, w, foot - top);
      ctx.filter = 'blur(5px)';
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      for (const outline of row.flatMap((g) => g.outlines)) {
        for (let up = 0; up <= CAP; up += 1.2) {
          ctx.beginPath();
          outline.forEach(([x, y], k) => {
            const cx = w / 2 + (x - STACK_WIDTH / 2) * px;
            const cy = h / 2 - (BASE[i] + y + up) * px;
            if (k) ctx.lineTo(cx, cy);
            else ctx.moveTo(cx, cy);
          });
          ctx.fill();
        }
      }
      ctx.restore();
    });
  });
}

function fadeTexture(): THREE.CanvasTexture {
  return canvasTexture('logo-fade', 4, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.35, '#777');
    g.addColorStop(1, '#3a3a3a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function WallLogo({ mood, glow }: { mood: Mood; glow: number }) {
  const letters = useMemo(lettersGeometry, []);
  useEffect(() => () => letters.dispose(), [letters]);
  const [concrete, uplight, fade] = useMemo(() => [concreteTexture(), uplightTexture(), fadeTexture()], []);
  const lamps = MOODS[mood].lamps;

  return (
    <group name="wall-logo" position={[L.x, L.y, BACK_WALL.z]}>
      <mesh position={[0, 0, SLAB / 2]} castShadow receiveShadow>
        <boxGeometry args={[L.w, L.h, SLAB]} />
        <meshStandardMaterial color="#3c3b39" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0, SLAB + 0.002]} receiveShadow>
        <planeGeometry args={[L.w, L.h]} />
        <meshStandardMaterial color="#4a4846" map={concrete} roughness={0.95} emissive={LIGHT} emissiveMap={uplight} emissiveIntensity={0.12 + lamps * 0.3} />
      </mesh>
      <mesh geometry={letters} position={[0, 0, SLAB]}>
        <meshStandardMaterial attach="material-0" color="#d6d1c6" roughness={0.9} emissive={LIGHT} emissiveMap={fade} emissiveIntensity={0.25 + lamps * 0.6} />
        <meshStandardMaterial attach="material-1" color="#3f3d3a" roughness={0.9} />
      </mesh>
      {BASE.map((y) => (
        <group key={y} position={[0, (y - BAR * 0.5) * U, SLAB]}>
          <mesh position={[0, -0.012, DEPTH / 2 + 0.02]}>
            <boxGeometry args={[L.letters + 0.06, 0.036, DEPTH + 0.04]} />
            <meshStandardMaterial color={PALETTE.graphite} roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.01, DEPTH / 2 + 0.015]}>
            <boxGeometry args={[L.letters, 0.016, DEPTH - 0.02]} />
            <meshBasicMaterial color={new THREE.Color(LIGHT).multiplyScalar(glow > 1 ? 1.5 : 1)} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
