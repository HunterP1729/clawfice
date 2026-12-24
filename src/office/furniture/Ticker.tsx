/**
 * The ticker along the top of the back wall. A trading floor would show prices; this one shows
 * who is in the office and what state they are in.
 */
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { translate } from '../../i18n/index.ts';
import { useOfficeStore } from '../../state/store.ts';
import { BACK_WALL, MEETING_ROOM } from '../layout.ts';
import { animationsOn, animSpeed } from '../runtime.ts';
import { MONO } from '../textures.ts';
import { OnWall } from '../walls.tsx';

const X0 = MEETING_ROOM.maxX + 0.2;
const X1 = BACK_WALL.to - 0.25;
const W = X1 - X0;
const H = 0.34;
const Y = 3.7;
const TEX_W = 4096;
const TEX_H = Math.round((TEX_W * H) / W);
/** Meters per second. */
const SPEED = 0.45;

const COLOR: Record<string, string> = {
  working: '#8fc4ff',
  waiting: '#ffc84a',
  error: '#ff6b5a',
  done: '#8fe08f',
  available: '#8fe08f',
};

interface Item {
  name: string;
  text: string;
  color: string;
}

function draw(ctx: CanvasRenderingContext2D, items: Item[]): void {
  ctx.fillStyle = '#0c0a08';
  ctx.fillRect(0, 0, TEX_W, TEX_H);
  ctx.font = `700 ${Math.round(TEX_H * 0.62)}px ${MONO}`;
  ctx.textBaseline = 'middle';
  const y = TEX_H / 2 + 3;
  const gap = TEX_H * 1.1;
  const widths = items.map((it) => ctx.measureText(`${it.name} ${it.text}`).width + gap);
  const round = widths.reduce((a, b) => a + b, 0);
  // Whole rounds only, spread out so that the tape joins up with itself.
  const rounds = Math.max(1, Math.floor(TEX_W / round));
  const fit = Math.min(1, TEX_W / round);
  const pad = Math.max(0, TEX_W - rounds * round) / (rounds * items.length);
  let x = 0;
  ctx.save();
  ctx.scale(fit, 1);
  for (let r = 0; r < rounds; r++) {
    items.forEach((it, i) => {
      ctx.fillStyle = '#ffd9a0';
      ctx.fillText(it.name, x, y);
      ctx.fillStyle = it.color;
      ctx.fillText(it.text, x + ctx.measureText(`${it.name} `).width, y);
      x += widths[i] + pad;
    });
  }
  ctx.restore();
  // Rows of LEDs
  ctx.fillStyle = 'rgba(12,10,8,0.4)';
  for (let ly = 0; ly < TEX_H; ly += 4) ctx.fillRect(0, ly, TEX_W, 1);
}

export function Ticker({ glow }: { glow: number }) {
  const locale = useOfficeStore((s) => s.settings.locale);
  // A string, so the tape is only redrawn when something on it changes.
  const tape = useOfficeStore((s) =>
    JSON.stringify(
      Object.values(s.agents).map((a): Item => {
        const stuck = !!a.stuck && a.state !== 'waiting';
        return {
          name: a.name.toUpperCase().slice(0, 24),
          text: (stuck ? translate(locale, 'app.stuck.short') : translate(locale, `state.${a.state}`)).toUpperCase(),
          color: stuck ? '#ffc84a' : (COLOR[a.state] ?? '#a39a8c'),
        };
      }),
    ),
  );
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = TEX_W;
    canvas.height = TEX_H;
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  useEffect(() => {
    const ctx = (texture.image as HTMLCanvasElement).getContext('2d');
    if (!ctx) return;
    const items = JSON.parse(tape) as Item[];
    draw(ctx, items.length ? items : [{ name: 'CLAWFICE', text: '···', color: '#a39a8c' }]);
    texture.needsUpdate = true;
  }, [tape, texture]);
  useFrame((_, delta) => {
    if (animationsOn()) texture.offset.x = (texture.offset.x + (Math.min(delta, 0.1) * animSpeed() * SPEED) / W) % 1;
  });
  return (
    <OnWall side="back">
      <mesh position={[(X0 + X1) / 2, Y, BACK_WALL.z + 0.13]}>
        <boxGeometry args={[W + 0.1, H + 0.1, 0.26]} />
        <meshStandardMaterial color="#14110f" roughness={0.6} />
      </mesh>
      <mesh position={[(X0 + X1) / 2, Y, BACK_WALL.z + 0.264]}>
        <planeGeometry args={[W, H]} />
        <meshBasicMaterial map={texture} toneMapped={false} color={new THREE.Color().setScalar(glow > 1 ? 1.25 : 1)} />
      </mesh>
    </OnWall>
  );
}
