/** Moves the isometric camera along the landing page's tour (see tour.ts). No user control. */
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { prefersReducedMotion } from '../runtime.ts';
import { damp } from '../util/random.ts';
import { fitZoom, placeCamera } from './iso.ts';
import { restAtStops, STOPS, tour } from './tour.ts';

const { degToRad, lerp } = THREE.MathUtils;

export function TourRig() {
  const at = useRef<number | null>(null);
  const target = useRef(new THREE.Vector3());

  useFrame(({ camera, size }, delta) => {
    if (!(camera instanceof THREE.OrthographicCamera)) return;
    const goal = restAtStops(tour.progress);
    at.current = at.current === null || prefersReducedMotion() ? goal : damp(at.current, goal, 5, Math.min(delta, 0.1));
    const i = Math.min(STOPS.length - 2, Math.floor(at.current));
    const k = at.current - i;
    const [a, b] = [STOPS[i], STOPS[i + 1]];
    const mix = (pick: (s: (typeof STOPS)[number]) => number) => lerp(pick(a), pick(b), k);

    const zoom = fitZoom(size.width, size.height) * Math.exp(mix((s) => Math.log(s.zoom)));
    const azimuth = degToRad(mix((s) => s.azimuth));
    // Aim left of the subject, so that it appears on the right.
    const aside = (mix((s) => s.shift) * size.width) / zoom;
    target.current.set(mix((s) => s.at[0]) - Math.cos(azimuth) * aside, mix((s) => s.at[1]), mix((s) => s.at[2]) + Math.sin(azimuth) * aside);
    placeCamera(camera, target.current, azimuth, degToRad(mix((s) => s.polar)));
    if (camera.zoom !== zoom) {
      camera.zoom = zoom;
      camera.userData.baseZoom = zoom;
      camera.updateProjectionMatrix();
    }
  });
  return null;
}
