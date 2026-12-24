/**
 * A character's body as a few merged, vertex-coloured meshes: one per part that moves on its own
 * (leg, torso, arm, head, eyes) instead of one per ball and capsule. All share one material.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ARM_LEN, charGeo, HEAD_OFFSET, HEAD_R } from './geometry.ts';
import type { Look } from './look.ts';

type V3 = [number, number, number];
interface Part {
  g: THREE.BufferGeometry;
  color: string;
  at?: V3;
  rot?: V3;
  scale?: V3 | number;
  /** Part of the shirt: lights up when the agent is selected. */
  shirt?: boolean;
}

export interface BodyGeometry {
  leg: THREE.BufferGeometry;
  torso: THREE.BufferGeometry;
  arm: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  /** Both eyes, centered on their own height so blinking can squash them. */
  eyes: THREE.BufferGeometry;
}

export const EYES_Y = HEAD_OFFSET + 0.035;
const DARK = '#1b1d1c';
const ACCENT = '#2b2f2c';
const CHEEK = '#f0968a';

function merge(parts: Part[]): THREE.BufferGeometry {
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  const list = parts.map((p) => {
    const g = p.g.clone();
    const s: V3 = typeof p.scale === 'number' ? [p.scale, p.scale, p.scale] : (p.scale ?? [1, 1, 1]);
    m.compose(new THREE.Vector3(...(p.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rot ?? [0, 0, 0]))), new THREE.Vector3(...s));
    g.applyMatrix4(m);
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    c.set(p.color);
    const color = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    g.setAttribute('shirt', new THREE.BufferAttribute(new Float32Array(n).fill(p.shirt ? 1 : 0), 1));
    return g;
  });
  const out = mergeGeometries(list);
  list.forEach((g) => g.dispose());
  return out;
}

function hair(look: Look): Part[] {
  const g = charGeo();
  const y = HEAD_OFFSET;
  const cap: Part = { g: g.hairCap, color: look.hairColor, at: [0, y, 0], rot: [-0.5, 0, 0] };
  const ball = (at: V3, scale: V3 | number, color = look.hairColor): Part => ({ g: g.sphere, color, at: [at[0], at[1] + y, at[2]], scale });
  switch (look.hair) {
    case 'bald':
      return [];
    case 'beanie':
      return [{ g: g.hairCap, color: look.hatColor, at: [0, y, 0], rot: [-0.32, 0, 0], scale: 1.04 }, ball([0, HEAD_R + 0.05, -0.04], 0.06, look.hatColor)];
    case 'cap':
      return [
        { g: g.hairCap, color: look.hatColor, at: [0, y, 0], rot: [-0.4, 0, 0], scale: 1.03 },
        { g: g.brim, color: look.hatColor, at: [0, y + 0.11, 0.2], rot: [0.25, 0, 0], scale: [1, 1, 0.9] },
      ];
    case 'curly':
      return [
        cap,
        ...[0, 1, 2, 3, 4, 5, 6].map((i) => {
          const a = (i / 7) * Math.PI * 2;
          return ball([Math.cos(a) * 0.17, 0.19, Math.sin(a) * 0.17 - 0.03], 0.085);
        }),
      ];
    case 'bun':
      return [cap, ball([0, 0.25, -0.1], 0.1)];
    case 'long':
      return [cap, ball([0, -0.12, -0.12], [0.25, 0.26, 0.16])];
    default:
      return [cap];
  }
}

function accessory(look: Look, shirt: string): Part[] {
  const g = charGeo();
  const y = HEAD_OFFSET;
  if (look.accessory === 'headset') {
    const side: V3 = [0, 0, Math.PI / 2];
    return [
      { g: g.band, color: ACCENT, at: [0, y, 0] },
      { g: g.cup, color: ACCENT, at: [HEAD_R + 0.01, y, 0], rot: side },
      { g: g.cup, color: ACCENT, at: [-HEAD_R - 0.01, y, 0], rot: side },
      { g: g.box, color: ACCENT, at: [HEAD_R - 0.02, y - 0.1, 0.12], rot: [0.5, -0.5, 0], scale: [0.012, 0.012, 0.2] },
      { g: g.sphere, color: shirt, at: [HEAD_R - 0.08, y - 0.15, 0.2], scale: 0.022, shirt: true },
    ];
  }
  if (look.accessory === 'glasses') {
    const z = HEAD_R * 0.97;
    return [
      { g: g.rim, color: DARK, at: [0.09, EYES_Y, z] },
      { g: g.rim, color: DARK, at: [-0.09, EYES_Y, z] },
      { g: g.box, color: DARK, at: [0, EYES_Y, z], scale: [0.08, 0.01, 0.01] },
    ];
  }
  return [];
}

export function buildBody(look: Look, shirt: string): BodyGeometry {
  const g = charGeo();
  const eye = (x: number): Part[] => [
    { g: g.sphere, color: DARK, at: [x, 0, HEAD_R * 0.93], scale: [0.036, 0.05, 0.02] },
    { g: g.sphere, color: '#ffffff', at: [x + 0.011, 0.018, HEAD_R * 0.93 + 0.016], scale: 0.011 },
  ];
  return {
    leg: merge([
      { g: g.leg, color: look.pants },
      { g: g.sphere, color: look.shoes, at: [0, -0.33, 0.035], scale: [0.075, 0.05, 0.11] },
    ]),
    torso: merge([
      { g: g.torso, color: shirt, at: [0, 0.29, 0], scale: [1, 1, 0.86], shirt: true },
      { g: g.belt, color: look.pants, at: [0, 0.06, 0], scale: [1, 1, 0.86] },
      { g: g.box, color: '#ffffff', at: [0.09, 0.4, 0.176], scale: [0.05, 0.065, 0.012] },
    ]),
    arm: merge([
      { g: g.arm, color: shirt, shirt: true },
      { g: g.sphere, color: look.skin, at: [0, -ARM_LEN, 0], scale: 0.06 },
    ]),
    head: merge([
      { g: g.head, color: look.skin, at: [0, HEAD_OFFSET, 0], scale: [1, 0.95, 0.96] },
      { g: g.sphere, color: CHEEK, at: [0.15, HEAD_OFFSET - 0.04, HEAD_R * 0.84], scale: [0.04, 0.024, 0.012] },
      { g: g.sphere, color: CHEEK, at: [-0.15, HEAD_OFFSET - 0.04, HEAD_R * 0.84], scale: [0.04, 0.024, 0.012] },
      { g: g.smile, color: DARK, at: [0, HEAD_OFFSET - 0.06, HEAD_R * 0.95], rot: [0, 0, Math.PI] },
      ...hair(look),
      ...accessory(look, shirt),
    ]),
    eyes: merge([...eye(0.09), ...eye(-0.09)]),
  };
}

export function disposeBody(b: BodyGeometry): void {
  Object.values(b).forEach((g: THREE.BufferGeometry) => g.dispose());
}

export interface BodyMaterial extends THREE.MeshStandardMaterial {
  /** 0 = full colour, 1 = grey (agent left). */
  grey: { value: number };
  /** Added to the shirt colour while selected. */
  glow: { value: THREE.Color };
}

export function bodyMaterial(): BodyMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0 }) as BodyMaterial;
  m.grey = { value: 0 };
  m.glow = { value: new THREE.Color(0) };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uGrey = m.grey;
    shader.uniforms.uGlow = m.glow;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float shirt;\nvarying float vShirt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShirt = shirt;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGrey;\nuniform vec3 uGlow;\nvarying float vShirt;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * 0.85), uGrey);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGlow * vShirt;');
  };
  // All characters share one compiled program.
  m.customProgramCacheKey = () => 'character-body';
  return m;
}
