/** Placing the isometric camera; shared by the app and the landing page's tour. */
import * as THREE from 'three';
import { clamp } from '../util/random.ts';

const RADIUS = 48;
export const MIN_POLAR = THREE.MathUtils.degToRad(18);
export const MAX_POLAR = THREE.MathUtils.degToRad(72);

/**
 * Default zoom (pixels per meter) for the viewport.
 * The projected diorama is ≈31.5 m wide and ≈20.5 m tall (incl. walls and slab) at the default angle.
 *  - landscape: framed ~1.2–1.25x closer than a full fit — only the empty tips of the diamond
 *    (back wall top, front floor corner, slab corners left/right) may be cropped;
 *  - portrait (phones): the whole width always fits.
 */
export function fitZoom(w: number, h: number): number {
  return Math.max(4, Math.min(w / (w < h ? 32.5 : 30), h / 19.2));
}

export function placeCamera(camera: THREE.Camera, target: THREE.Vector3, az: number, polar: number): void {
  const p = clamp(polar, MIN_POLAR, MAX_POLAR);
  camera.position.set(
    target.x + RADIUS * Math.sin(p) * Math.sin(az),
    target.y + RADIUS * Math.cos(p),
    target.z + RADIUS * Math.sin(p) * Math.cos(az),
  );
  camera.lookAt(target);
}
