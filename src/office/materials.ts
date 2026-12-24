/**
 * Art direction palette + shared materials.
 * Brutalist: sand-coloured raw concrete, smoked timber and dark bronze, with rust, spice and slate
 * blue as the only accents. Light does the rest (see atmosphere/wells.ts). The names are roles
 * kept from the first palette: `teal` is the slate blue, `sage` the stone, `mustard` the spice.
 * Materials are module-level singletons (shared across meshes; three uploads them per renderer).
 */
import * as THREE from 'three';
import { concreteMaterial } from './concrete.ts';

export const BRAND = '#77DD77';
export const BACKGROUND = '#0a0b0a';

export const PALETTE = {
  concrete: '#b3ab9d',
  concreteDark: '#69645b',
  oak: '#6e5744',
  oakLight: '#a39682',
  walnut: '#4f3b2e',
  walnutDark: '#2e231c',
  wall: '#b8afa0',
  wallSage: '#aaa192',
  graphite: '#26231f',
  graphiteSoft: '#3a3631',
  charcoal: '#191714',
  cream: '#ddd2bd',
  sage: '#8d8674',
  sageDark: '#565043',
  teal: '#48677f',
  tealDark: '#2f4658',
  mustard: '#bd8a42',
  terracotta: '#96563b',
  clay: '#7c4c39',
  blush: '#c99a7a',
  metal: '#8f877b',
  chrome: '#b9b0a2',
  plasticWhite: '#d9d2c4',
  screenOff: '#0d100e',
  water: '#8fb4c8',
  foliage: ['#5d6f45', '#6f7d4c', '#4c5f40', '#7f8a55', '#55683f', '#8a9060'],
  books: ['#a14e2c', '#c8892f', '#48677f', '#8d8674', '#ddd2bd', '#2f4658', '#3a3631', '#6e5744', '#8c4a30', '#b9b0a2', '#565043', '#2e231c'],
  /** Light strips in the building itself. */
  strip: '#ffb765',
  brand: BRAND,
} as const;

export type Finish = 'matte' | 'satin' | 'gloss' | 'metal' | 'fabric' | 'foliage' | 'ceramic' | 'concrete' | 'glow';

const cache = new Map<Finish, THREE.Material>();

/** White-based materials: per-instance color comes from InstancedMesh.instanceColor. */
export function finishMaterial(f: Finish): THREE.Material {
  let m = cache.get(f);
  if (m) return m;
  switch (f) {
    case 'matte':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, metalness: 0 });
      break;
    case 'satin':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, metalness: 0.02 });
      break;
    case 'gloss':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.28, metalness: 0.05 });
      break;
    case 'ceramic':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0 });
      break;
    case 'metal':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0.75 });
      break;
    case 'fabric':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.97, metalness: 0 });
      break;
    case 'foliage':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, metalness: 0, flatShading: true });
      break;
    case 'concrete':
      m = concreteMaterial();
      break;
    case 'glow':
      m = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
      break;
  }
  cache.set(f, m);
  return m;
}

/** Emissive boost: with post-processing (HDR + bloom) glowing things are pushed above 1.0. */
export function glowBoost(postFx: boolean): number {
  return postFx ? 2.4 : 1;
}
