/**
 * Idea hologram: a projector on the floor showing the latest ideas agents put on the board
 * (lines they marked "IDEA:"). The full list is in the sidebar.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Idea } from '../../../shared/protocol.ts';
import { translate } from '../../i18n/index.ts';
import { useOfficeStore, type Locale } from '../../state/store.ts';
import { PLACES } from '../layout.ts';
import { animationsOn } from '../runtime.ts';
import { fontsReady, MONO, SANS, wrapText } from '../textures.ts';

const W = 1024;
const H = 680;
const CYAN = '#8be9ff';
const MAX_SHOWN = 3;

function draw(ctx: CanvasRenderingContext2D, ideas: readonly Idea[], locale: Locale): void {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(8, 38, 54, 0.92)';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, W - 10, H - 10);
  ctx.fillStyle = 'rgba(139, 233, 255, 0.05)';
  for (let y = 0; y < H; y += 8) ctx.fillRect(0, y, W, 3);

  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 58px ${SANS}`;
  ctx.fillStyle = CYAN;
  ctx.fillText(translate(locale, 'ideas.title'), 48, 88);

  if (ideas.length === 0) {
    ctx.font = `500 38px ${SANS}`;
    ctx.fillStyle = 'rgba(214, 246, 255, 0.7)';
    ctx.fillText(translate(locale, 'ideas.empty'), 48, 170);
    return;
  }
  let y = 160;
  for (const idea of ideas.slice(0, MAX_SHOWN)) {
    ctx.font = `600 54px ${SANS}`;
    const all = wrapText(ctx, idea.text, W - 140);
    const rows = all.slice(0, 2);
    if (all.length > 2) rows[1] = `${rows[1]}…`;
    if (y + rows.length * 60 + 24 > H - 20) break;
    ctx.fillStyle = idea.color;
    ctx.beginPath();
    ctx.arc(62, y - 18, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#eafaff';
    rows.forEach((r, i) => ctx.fillText(r, 96, y + i * 60));
    y += rows.length * 60;
    ctx.font = `500 32px ${MONO}`;
    ctx.fillStyle = idea.color;
    ctx.fillText(idea.agentName, 96, y - 14);
    y += 54;
  }
}

export function IdeaHologram() {
  const allIdeas = useOfficeStore((s) => s.ideas);
  const project = useOfficeStore((s) => s.filters.project);
  const locale = useOfficeStore((s) => s.settings.locale);
  const ideas = useMemo(() => (project ? allIdeas.filter((i) => i.projectName === project) : allIdeas), [allIdeas, project]);
  const panel = useRef<THREE.Group>(null);

  const { texture, ctx } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return { texture: tex, ctx: canvas.getContext('2d') };
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);

  useEffect(() => {
    if (!ctx) return;
    let live = true;
    const paint = () => {
      draw(ctx, ideas, locale);
      texture.needsUpdate = true;
    };
    paint();
    // Drawn again once the bundled fonts are ready.
    void fontsReady().then(() => live && paint());
    return () => {
      live = false;
    };
  }, [ctx, texture, ideas, locale]);

  useFrame(({ clock }) => {
    if (panel.current) panel.current.position.y = h.y + (animationsOn() ? Math.sin(clock.elapsedTime * 1.1) * 0.03 : 0);
  });

  const h = PLACES.ideaHologram;
  return (
    <group name="idea-hologram" position={[h.x, 0, h.z]} rotation={[0, h.yaw, 0]}>
      <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[h.r * 0.85, h.r, 0.1, 32]} />
        <meshStandardMaterial color="#20282b" roughness={0.4} metalness={0.4} />
      </mesh>
      <mesh position={[0, 0.105, 0]}>
        <cylinderGeometry args={[h.r * 0.55, h.r * 0.55, 0.012, 32]} />
        <meshBasicMaterial color={CYAN} toneMapped={false} />
      </mesh>
      {/* light cone between the projector and the panel */}
      <mesh position={[0, (h.y - h.h / 2) / 2 + 0.05, 0]}>
        <cylinderGeometry args={[h.w * 0.36, h.r * 0.5, h.y - h.h / 2 - 0.1, 32, 1, true]} />
        <meshBasicMaterial color={CYAN} transparent opacity={0.09} side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <group ref={panel} position={[0, h.y, 0]}>
        {/* One face per side, so the text is never mirrored in first person. */}
        {[0, Math.PI].map((yaw) => (
          <mesh key={yaw} rotation={[0, yaw, 0]} position={[0, 0, yaw ? -0.004 : 0.004]} renderOrder={8}>
            <planeGeometry args={[h.w, h.h]} />
            <meshBasicMaterial map={texture} transparent opacity={0.94} depthWrite={false} toneMapped={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
