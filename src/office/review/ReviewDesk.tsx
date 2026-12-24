/**
 * Review desk: finished work waits here as a stack of folders, riskiest on top, until the user
 * marks it as reviewed. The furniture itself is static (furniture/reviewDesk.ts); this draws the
 * sign with the count, and the folders (one instanced draw each for covers and paper).
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { RiskLevel } from '../../../shared/review.ts';
import { translate } from '../../i18n/index.ts';
import { useReviewed, useReviewLists } from '../../state/reviewed.ts';
import { useOfficeStore } from '../../state/store.ts';
import { PLACES } from '../layout.ts';
import { fontsReady, SANS } from '../textures.ts';
import { folderLevels, MAX_FOLDERS } from './folders.ts';

const STEP = 0.05;
const COLOR: Record<RiskLevel, string> = { high: '#b8321f', medium: '#a8640a', low: '#3b7f46' };
const P = PLACES.reviewDesk;

const dummy = new THREE.Object3D();
const color = new THREE.Color();
const noRaycast = () => null;

export function ReviewDesk() {
  const { open } = useReviewLists();
  useEffect(() => () => void (document.body.style.cursor = ''), []);
  return (
    <group
      name="review-desk"
      position={[P.x, 0, P.z]}
      onClick={(e) => {
        e.stopPropagation();
        useReviewed.getState().openReview();
      }}
      onPointerOver={() => (document.body.style.cursor = 'pointer')}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      {/* Easy to hit: the whole desk is the button. */}
      <mesh position={[0, P.h / 2 + 0.2, 0]}>
        <boxGeometry args={[P.w, P.h + 0.4, P.d]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
      <Folders levels={folderLevels(open).join()} />
      <Sign count={open.length} />
    </group>
  );
}

/** `levels`: risk levels from the bottom up, joined with commas. */
function Folders({ levels }: { levels: string }) {
  const covers = useRef<THREE.InstancedMesh>(null);
  const paper = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!covers.current || !paper.current) return;
    const list = levels ? (levels.split(',') as RiskLevel[]) : [];
    list.forEach((level, i) => {
      // A real pile is never quite straight.
      dummy.position.set(P.tray + Math.sin(i * 2.4) * 0.02, P.h + 0.055 + i * STEP, 0.02 + Math.cos(i * 1.7) * 0.015);
      dummy.rotation.set(0, Math.sin(i * 3.1) * 0.07, 0);
      dummy.updateMatrix();
      covers.current?.setMatrixAt(i, dummy.matrix);
      covers.current?.setColorAt(i, color.set(COLOR[level]));
      // Paper under the cover, so the risk colour stays in sight.
      dummy.position.y -= 0.022;
      dummy.updateMatrix();
      paper.current?.setMatrixAt(i, dummy.matrix);
    });
    for (const m of [covers.current, paper.current]) {
      m.count = list.length;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }, [levels]);
  return (
    <>
      <instancedMesh ref={covers} args={[undefined, undefined, MAX_FOLDERS]} castShadow frustumCulled={false} raycast={noRaycast}>
        <boxGeometry args={[0.62, 0.028, 0.44]} />
        <meshStandardMaterial roughness={0.75} />
      </instancedMesh>
      <instancedMesh ref={paper} args={[undefined, undefined, MAX_FOLDERS]} frustumCulled={false} raycast={noRaycast}>
        <boxGeometry args={[0.57, 0.016, 0.4]} />
        <meshStandardMaterial color="#f3ecdc" roughness={0.9} />
      </instancedMesh>
    </>
  );
}

/** Name of the desk and number of open items, set into its front. */
function Sign({ count }: { count: number }) {
  const locale = useOfficeStore((s) => s.settings.locale);
  const { texture, ctx } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 704;
    canvas.height = 256;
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
      const { width, height } = ctx.canvas;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#ffb765';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.font = `700 ${locale === 'en' ? 104 : 86}px ${SANS}`;
      ctx.fillText(translate(locale, 'review.sign'), 8, height / 2);
      ctx.textAlign = 'right';
      ctx.font = `700 200px ${SANS}`;
      ctx.fillText(count > 99 ? '99' : String(count), width - 8, height / 2 + 10);
      texture.needsUpdate = true;
    };
    paint();
    void fontsReady().then(() => live && paint());
    return () => {
      live = false;
    };
  }, [ctx, texture, count, locale]);
  return (
    <mesh position={[0, P.h * 0.45, P.d / 2 - 0.02]} raycast={noRaycast}>
      <planeGeometry args={[1.3, 0.473]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} opacity={count > 0 ? 1 : 0.45} />
    </mesh>
  );
}
