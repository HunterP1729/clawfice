/**
 * Lighting for the time of day: sun or moon through the light wells and left-wall window (soft PCF shadows),
 * hemisphere + ambient fill, a cool front fill light, a couple of warm practical lights and a
 * Lightformer-based environment (no presets / no network).
 */
import { useEffect, useRef } from 'react';
import { Environment, Lightformer } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MOODS, type Mood } from './atmosphere/mood.ts';
import { DESK_CLUSTERS, PLACES } from './layout.ts';
import { house } from './mole/house.ts';
import type { QualityConfig } from './runtime.ts';

export function Lights({ config, mood }: { config: QualityConfig; mood: Mood }) {
  const m = MOODS[mood];
  const sun = useRef<THREE.DirectionalLight>(null);

  useEffect(() => {
    const l = sun.current;
    if (!l) return;
    l.target.position.set(0, 0, 0);
    l.target.updateMatrixWorld();
    const cam = l.shadow.camera as THREE.OrthographicCamera;
    cam.left = -22;
    cam.right = 22;
    cam.top = 18;
    cam.bottom = -18;
    cam.near = 1;
    cam.far = 70;
    cam.updateProjectionMatrix();
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.03;
    l.shadow.radius = config.quality === 'high' ? 5 : 3;
    l.shadow.mapSize.set(config.shadowMapSize, config.shadowMapSize);
    l.shadow.map?.dispose();
    l.shadow.map = null;
    l.shadow.needsUpdate = true;
  }, [config, mood]);

  // Turned down while the Mole is on stage: only the strength of the lights changes.
  const room = useRef<THREE.Group>(null);
  const shown = useRef(1);
  useFrame(({ scene }) => {
    const k = house.level;
    if (k === 1 && shown.current === 1) return;
    shown.current = k;
    for (const l of room.current?.children ?? []) if (l instanceof THREE.Light) l.intensity = (l.userData.full as number) * k;
    scene.environmentIntensity = m.environment * k;
  });
  const lit = (intensity: number) => ({ intensity, userData: { full: intensity } });

  const lamp = PLACES.floorLamp;
  const island = PLACES.island;

  return (
    <group ref={room}>
      <ambientLight {...lit(m.ambient.intensity)} color={m.ambient.color} />
      <hemisphereLight color={m.sky.top} groundColor={m.sky.bottom} {...lit(m.sky.intensity)} />
      <directionalLight ref={sun} position={m.sun.at} {...lit(config.shadows ? m.sun.intensity : m.sun.intensity * 0.1)} color={m.sun.color} castShadow={config.shadows} />
      <directionalLight position={[14, 10, 16]} {...lit(m.fill.intensity)} color={m.fill.color} />
      {config.pointLights && (
        <>
          <pointLight position={[lamp.x, 1.5, lamp.z]} {...lit(2 + m.lamps * 5)} distance={6.5} decay={2} color="#ffc98a" />
          <pointLight position={[island.x, 2.0, island.z]} {...lit(1.6 + m.lamps * 4)} distance={6} decay={2} color="#ffd9a0" />
          {DESK_CLUSTERS.map((c) => (
            <pointLight key={c.id} position={[c.cx, 2.1, c.cz]} {...lit(m.lamps * 7)} distance={6.5} decay={2} color="#ffc890" />
          ))}
        </>
      )}
      <Environment resolution={128} frames={1} environmentIntensity={m.environment}>
        <color attach="background" args={['#2b241b']} />
        <Lightformer form="rect" intensity={2.2} color="#fff1dc" position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={[20, 14, 1]} />
        <Lightformer form="rect" intensity={1.4} color="#ffd9b0" position={[-10, 3, 0]} rotation-y={Math.PI / 2} scale={[14, 4, 1]} />
        <Lightformer form="rect" intensity={0.8} color="#ffe2c0" position={[10, 4, 6]} rotation-y={-Math.PI / 2} scale={[12, 5, 1]} />
        <Lightformer form="ring" intensity={1.2} color="#ffb765" position={[0, 4, -10]} scale={3} />
      </Environment>
    </group>
  );
}
