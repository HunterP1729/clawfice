/**
 * The Mole's moment: the lights go out, and when a single spotlight comes on, the agent that played
 * the Mole is standing by the review desk. It bows if its bug was approved, and puts its hands up
 * if it was found. Without animations nobody moves in the dark and the lights stay on.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useMole, type Verdict } from '../../state/mole.ts';
import { useOfficeStore } from '../../state/store.ts';
import { WALL } from '../layout.ts';
import { animationsOn, useScene } from '../runtime.ts';
import { canvasTexture, softDotTexture } from '../textures.ts';
import { clamp } from '../util/random.ts';
import { house, useStar } from './house.ts';
import { BOW_TURN, STAGE } from './stage.ts';

/** Seconds into the scene. */
const DARK = 0.3;
const ENTER = 0.75;
const SPOT_ON = 1.05;
const HOUSE_BACK = 6.2;
const END = 7.6;
/** What shines without being a light: sunbeams, lamp halos, the sky in the windows, the idea board. */
const HALOS = ['shafts', 'window-beams', 'lamp-glow', 'windows', 'idea-hologram'];
const WARM = '#ffe2b8';

export function MoleStage() {
  const enabled = useMole((s) => s.enabled);
  // The light is there as soon as the Mole plays: adding one mid-scene makes the picture stall.
  return enabled ? <Stage /> : null;
}

function Stage() {
  const { crowd } = useScene();
  const scene = useThree((s) => s.scene);
  const verdict = useMole((s) => s.verdict);
  const act = useRef<{ verdict: Verdict; key: string; time: number; entered: boolean } | null>(null);
  const spot = useRef<THREE.SpotLight>(null);
  const beam = useRef<THREE.Mesh>(null);
  const pool = useRef<THREE.Mesh>(null);
  const target = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(STAGE.x, 0.6, STAGE.z);
    return o;
  }, []);
  const fade = useMemo(
    () =>
      canvasTexture('stage-beam', 4, 128, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, 'rgba(255,255,255,0.9)');
        g.addColorStop(1, 'rgba(255,255,255,0.05)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }),
    [],
  );

  const light = (level: number, k: number) => {
    house.level = level;
    for (const name of HALOS) {
      const o = scene.getObjectByName(name);
      if (o) o.visible = level > 0.5;
    }
    if (spot.current) spot.current.intensity = 260 * k;
    const glows: [THREE.Mesh | null, number][] = [
      [beam.current, 0.1],
      [pool.current, 0.35],
    ];
    for (const [mesh, opacity] of glows) {
      if (!mesh) continue;
      mesh.visible = k > 0;
      (mesh.material as THREE.MeshBasicMaterial).opacity = opacity * k;
    }
  };
  const finish = () => {
    const a = act.current;
    act.current = null;
    light(1, 0);
    useStar.setState({ star: null });
    if (!a?.entered) return;
    crowd.dismiss(a.key);
    const st = useOfficeStore.getState();
    if (st.viewMode === 'overview' && !st.followKey && !st.selectedKey) st.camera('reset');
  };
  const latest = useRef(finish);
  useEffect(() => {
    latest.current = finish;
  });
  useEffect(() => () => latest.current(), []);

  useEffect(() => {
    const key = verdict?.moleKey;
    if (!verdict || !key) {
      // Closed early: skip to the end, so the lights still come back up softly.
      if (act.current) act.current.time = Math.max(act.current.time, HOUSE_BACK);
      return;
    }
    if (act.current) latest.current();
    act.current = { verdict, key, time: 0, entered: false };
  }, [verdict]);

  useFrame((_, delta) => {
    const a = act.current;
    if (!a) return;
    const animate = animationsOn();
    a.time += Math.min(delta, 0.1);
    const t = a.time;
    if (!a.entered && (t >= ENTER || !animate) && t < HOUSE_BACK) {
      const missed = a.verdict.outcome === 'missed';
      const yaw = STAGE.yaw + (missed ? BOW_TURN : 0);
      // A step back for the bow, so it bends into the middle of the light.
      const back = missed ? 0.4 : 0;
      a.entered = crowd.perform(a.key, { x: STAGE.x - Math.sin(yaw) * back, z: STAGE.z - Math.cos(yaw) * back, yaw }, missed ? 'bow' : 'unmasked');
      const st = useOfficeStore.getState();
      if (a.entered && st.viewMode === 'overview') {
        st.follow(null);
        st.focus(a.key);
      }
    }
    if (t >= END) return finish();
    if (!animate) return;
    const star = t < HOUSE_BACK ? a.key : null;
    if (useStar.getState().star !== star) useStar.setState({ star });
    const back = clamp((t - HOUSE_BACK) / (END - HOUSE_BACK), 0, 1);
    const level = t < HOUSE_BACK ? 1 - clamp(t / DARK, 0, 1) : back * back * (3 - 2 * back);
    light(Math.max(0.02, level), t < SPOT_ON ? 0 : clamp((t - SPOT_ON) / 0.12, 0, 1) * (1 - back));
  });

  return (
    <group name="mole-stage">
      <primitive object={target} />
      <spotLight ref={spot} position={[STAGE.x + 1.2, WALL.height + 1.5, STAGE.z + 1.2]} target={target} intensity={0} color={WARM} angle={0.27} penumbra={0.35} distance={9} decay={2} />
      <mesh ref={beam} position={[STAGE.x, WALL.height / 2, STAGE.z]} visible={false} renderOrder={6}>
        <cylinderGeometry args={[0.35, 1.25, WALL.height, 40, 1, true]} />
        <meshBasicMaterial map={fade} color={WARM} transparent depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={pool} position={[STAGE.x, 0.017, STAGE.z]} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={2}>
        <planeGeometry args={[3.4, 3.4]} />
        <meshBasicMaterial map={softDotTexture()} color={WARM} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
    </group>
  );
}
