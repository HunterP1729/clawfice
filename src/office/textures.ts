/**
 * Procedural CanvasTextures (no downloaded assets, no network).
 * Textures are cached module-level and created lazily in the browser.
 * Text textures draw immediately with fallback fonts and redraw once the page fonts
 * ('Space Grotesk Variable' / 'JetBrains Mono Variable', bundled via @fontsource) are ready.
 */
import * as THREE from 'three';
import { BRAND, PALETTE } from './materials.ts';
import { mulberry32 } from './util/random.ts';

export const SANS = '"Space Grotesk Variable", "Space Grotesk", ui-sans-serif, system-ui, sans-serif';
export const MONO = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, Consolas, monospace';

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

const cache = new Map<string, THREE.CanvasTexture>();

let fontsPromise: Promise<void> | null = null;
/** Resolves when the bundled web fonts are usable in canvas (never rejects). */
export function fontsReady(): Promise<void> {
  if (fontsPromise) return fontsPromise;
  if (typeof document === 'undefined' || !document.fonts) {
    fontsPromise = Promise.resolve();
    return fontsPromise;
  }
  const loads = [
    document.fonts.load('700 64px "Space Grotesk Variable"'),
    document.fonts.load('500 64px "Space Grotesk Variable"'),
    document.fonts.load('500 32px "JetBrains Mono Variable"'),
    document.fonts.load('700 32px "JetBrains Mono Variable"'),
  ];
  fontsPromise = Promise.allSettled(loads)
    .then(() => document.fonts.ready)
    .then(
      () => undefined,
      () => undefined,
    );
  return fontsPromise;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Create (or reuse) a cached canvas texture. `text` textures redraw after fonts load. */
export function canvasTexture(key: string, w: number, h: number, draw: Draw, opts: { text?: boolean; repeat?: [number, number]; anisotropy?: number; srgb?: boolean } = {}): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  if (opts.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 4;
  if (opts.repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  if (opts.text) {
    void fontsReady().then(() => {
      ctx.clearRect(0, 0, w, h);
      draw(ctx, w, h);
      tex.needsUpdate = true;
    });
  }
  cache.set(key, tex);
  return tex;
}

/** Split text into lines no wider than `maxW` with the context's current font. */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxW && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/* --------------------------------- Floors --------------------------------- */

/** Polished concrete: 2 m slabs, clouded, with saw-cut joints. One tile = 4 × 4 slabs. */
export function slabFloorTexture(): THREE.CanvasTexture {
  return canvasTexture(
    'floor-slab',
    1024,
    1024,
    (ctx, w, h) => {
      const rng = mulberry32(7);
      const n = 4;
      const s = w / n;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const l = 47 + rng() * 4;
          ctx.fillStyle = `hsl(33, 8%, ${l}%)`;
          ctx.fillRect(i * s, j * s, s, s);
          ctx.save();
          ctx.beginPath();
          ctx.rect(i * s, j * s, s, s);
          ctx.clip();
          for (let k = 0; k < 14; k++) {
            const x = (i + rng()) * s;
            const y = (j + rng()) * s;
            const r = 50 + rng() * 110;
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            const rgb = rng() < 0.5 ? '255,245,225' : '40,30,20';
            g.addColorStop(0, `rgba(${rgb},0.09)`);
            g.addColorStop(1, `rgba(${rgb},0)`);
            ctx.fillStyle = g;
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
          }
          ctx.restore();
        }
      }
      for (let i = 0; i < 5000; i++) {
        ctx.fillStyle = `rgba(35,25,15,${rng() * 0.13})`;
        ctx.fillRect(rng() * w, rng() * h, 1 + rng(), 1 + rng());
      }
      ctx.fillStyle = 'rgba(30,22,15,0.5)';
      for (let i = 0; i < n; i++) {
        ctx.fillRect(i * s, 0, 2, h);
        ctx.fillRect(0, i * s, w, 2);
      }
    },
    { repeat: [26 / 8, 18 / 8], anisotropy: 8 },
  );
}

/** Kitchen tiles: one tile 0.4 m, texture = 4×4 tiles (1.6 m). */
export function tileTexture(): THREE.CanvasTexture {
  return canvasTexture(
    'floor-tile',
    512,
    512,
    (ctx, w, h) => {
      const n = 4;
      const s = w / n;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          ctx.fillStyle = (i + j) % 2 === 0 ? '#5b554b' : '#524c43';
          ctx.fillRect(i * s, j * s, s, s);
        }
      ctx.strokeStyle = '#37322b';
      ctx.lineWidth = 4;
      for (let i = 0; i <= n; i++) {
        ctx.beginPath();
        ctx.moveTo(i * s, 0);
        ctx.lineTo(i * s, h);
        ctx.moveTo(0, i * s);
        ctx.lineTo(w, i * s);
        ctx.stroke();
      }
    },
    { repeat: [7 / 1.6, 4.8 / 1.6] },
  );
}

/** Meeting room carpet (dark sand noise). */
export function carpetTexture(): THREE.CanvasTexture {
  return canvasTexture(
    'floor-carpet',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#574a3d';
      ctx.fillRect(0, 0, w, h);
      const rng = mulberry32(3);
      for (let i = 0; i < 2600; i++) {
        ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
        ctx.fillRect(rng() * w, rng() * h, 2, 2);
      }
    },
    { repeat: [7, 5.6] },
  );
}

/** Carpet under a desk cluster: near-black, with the thin grid of a trading floor. */
export function workspaceRugTexture(): THREE.CanvasTexture {
  return canvasTexture('rug-workspace', 768, 512, (ctx, w, h) => {
    ctx.fillStyle = '#37322c';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(200,175,140,0.13)';
    for (let x = 0; x < w; x += 64) ctx.fillRect(x, 0, 2, h);
    for (let y = 0; y < h; y += 64) ctx.fillRect(0, y, w, 2);
    ctx.strokeStyle = PALETTE.mustard;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.globalAlpha = 1;
    const rng = mulberry32(21);
    for (let i = 0; i < 7000; i++) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,240,220,0.04)';
      ctx.fillRect(rng() * w, rng() * h, 2, 2);
    }
  });
}

/** Quarter-circle (Truchet) tiles turned at random: every line on it joins up into one maze. */
function truchet(ctx: CanvasRenderingContext2D, x0: number, y0: number, cols: number, rows: number, s: number, seed: number): void {
  const rng = mulberry32(seed);
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const x = x0 + i * s;
      const y = y0 + j * s;
      const flip = rng() < 0.5;
      ctx.beginPath();
      if (flip) ctx.arc(x, y, s / 2, 0, Math.PI / 2);
      else ctx.arc(x + s, y, s / 2, Math.PI / 2, Math.PI);
      ctx.stroke();
      ctx.beginPath();
      if (flip) ctx.arc(x + s, y + s, s / 2, Math.PI, Math.PI * 1.5);
      else ctx.arc(x, y + s, s / 2, -Math.PI / 2, 0);
      ctx.stroke();
    }
  }
}

/** Lounge rug: a maze of quarter circles in sand on rust. */
export function loungeRugTexture(): THREE.CanvasTexture {
  return canvasTexture('rug-lounge', 1024, 812, (ctx, w, h) => {
    ctx.fillStyle = '#c4b291';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(40, 40, w - 80, h - 80);
    ctx.fillStyle = PALETTE.clay;
    ctx.fill();
    ctx.clip();
    ctx.strokeStyle = '#cdbb9a';
    ctx.lineWidth = 24;
    truchet(ctx, 40, 40, 12, 10, 79, 14);
    ctx.restore();
    const rng = mulberry32(11);
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(rng() * w, rng() * h, 2, 2);
    }
  });
}

export function doorMatTexture(): THREE.CanvasTexture {
  return canvasTexture('rug-door', 256, 384, (ctx, w, h) => {
    ctx.fillStyle = '#3b3530';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#4a433c';
    for (let y = 14; y < h; y += 16) ctx.fillRect(14, y, w - 28, 7);
    ctx.strokeStyle = PALETTE.mustard;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.globalAlpha = 1;
  });
}

/* ------------------------------ Soft sprites ------------------------------ */

export function blobShadowTexture(): THREE.CanvasTexture {
  return canvasTexture(
    'blob-shadow',
    128,
    128,
    (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(0,0,0,0.85)');
      g.addColorStop(0.45, 'rgba(0,0,0,0.45)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    { srgb: false },
  );
}

export function softDotTexture(): THREE.CanvasTexture {
  return canvasTexture('soft-dot', 64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/** Ring gradient for selection / status rings on the floor. */
export function ringTexture(): THREE.CanvasTexture {
  return canvasTexture('ring', 256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.28, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.25)');
    g.addColorStop(0.78, 'rgba(255,255,255,1)');
    g.addColorStop(0.86, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/** Daylight seen through the windows: sky gradient, soft clouds, distant skyline. */
const SKY = {
  day: { stops: ['#9fcdf2', '#d9ecf7', '#fff1dc'], cloud: 'rgba(255,255,255,0.75)', city: ['rgba(150,175,195,0.55)', 'rgba(170,192,208,0.5)'], trees: 'rgba(110,150,110,0.75)' },
  sunset: { stops: ['#5b5f9e', '#f0866a', '#ffd08a'], cloud: 'rgba(255,190,170,0.5)', city: ['rgba(80,60,95,0.8)', 'rgba(100,70,100,0.75)'], trees: 'rgba(50,45,60,0.9)' },
  night: { stops: ['#050818', '#101a3c', '#26305c'], cloud: 'rgba(90,110,170,0.12)', city: ['rgba(12,16,34,0.95)', 'rgba(18,22,44,0.95)'], trees: 'rgba(6,10,18,0.95)' },
} as const;

export function skyTexture(mood: keyof typeof SKY = 'day'): THREE.CanvasTexture {
  const look = SKY[mood];
  return canvasTexture(`sky-${mood}`, 512, 384, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    look.stops.forEach((c, i) => g.addColorStop([0, 0.55, 1][i], c));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const rng = mulberry32(5);
    ctx.fillStyle = look.cloud;
    for (let i = 0; i < 6; i++) {
      const cx = rng() * w;
      const cy = 40 + rng() * 120;
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        ctx.ellipse(cx + k * 22 - 30, cy + Math.sin(k) * 6, 34, 16, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // distant skyline
    let x = 0;
    while (x < w) {
      const bw = 24 + rng() * 46;
      const bh = 40 + rng() * 110;
      ctx.fillStyle = look.city[rng() < 0.5 ? 0 : 1];
      ctx.fillRect(x, h - bh, bw, bh);
      if (mood !== 'day') {
        // lit windows
        const lit = mulberry32(Math.round(x * 13));
        for (let wy = h - bh + 8; wy < h - 14; wy += 11) {
          for (let wx = x + 5; wx < x + bw - 6; wx += 9) {
            if (lit() > (mood === 'night' ? 0.45 : 0.2)) continue;
            ctx.fillStyle = lit() < 0.7 ? '#ffcf7a' : '#bcd8ff';
            ctx.fillRect(wx, wy, 4, 5);
          }
        }
      }
      x += bw + 2;
    }
    // trees
    ctx.fillStyle = look.trees;
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.arc(rng() * w, h - 8 + rng() * 10, 18 + rng() * 22, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/* --------------------------------- Badges --------------------------------- */

export type BadgeKind = 'waiting' | 'error' | 'unknown' | 'done' | 'toolError' | 'unproven' | 'stuck';

const BADGE_STYLE: Record<BadgeKind, { bg: string; fg: string }> = {
  waiting: { bg: '#ffc84a', fg: '#3a2a00' },
  error: { bg: '#ff5f5f', fg: '#ffffff' },
  unknown: { bg: '#b39dff', fg: '#1f1440' },
  done: { bg: '#77dd77', fg: '#0d2a0d' },
  unproven: { bg: '#ffb020', fg: '#3a2400' },
  toolError: { bg: '#ff7a59', fg: '#ffffff' },
  stuck: { bg: '#ffb020', fg: '#3a2400' },
};

/** Round status badge (sprite) with a symbol. */
export function badgeTexture(kind: BadgeKind): THREE.CanvasTexture {
  return canvasTexture(
    `badge-${kind}`,
    160,
    160,
    (ctx, w, h) => {
      const { bg, fg } = BADGE_STYLE[kind];
      const cx = w / 2;
      const cy = h / 2;
      ctx.clearRect(0, 0, w, h);
      // glow
      const g = ctx.createRadialGradient(cx, cy, 40, cx, cy, 80);
      g.addColorStop(0, bg);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 56, 0, Math.PI * 2);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.stroke();
      ctx.fillStyle = fg;
      ctx.strokeStyle = fg;
      if (kind === 'done') {
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 26, cy + 2);
        ctx.lineTo(cx - 6, cy + 22);
        ctx.lineTo(cx + 28, cy - 20);
        ctx.stroke();
      } else if (kind === 'stuck') {
        // arrow going round in circles
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.arc(cx, cy, 27, -Math.PI * 0.25, Math.PI * 1.4);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 14, cy - 44);
        ctx.lineTo(cx + 18, cy - 28);
        ctx.lineTo(cx - 12, cy - 8);
        ctx.closePath();
        ctx.fill();
      } else if (kind === 'waiting') {
        // hourglass
        ctx.lineWidth = 7;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 22, cy - 30);
        ctx.lineTo(cx + 22, cy - 30);
        ctx.lineTo(cx + 3, cy);
        ctx.lineTo(cx + 22, cy + 30);
        ctx.lineTo(cx - 22, cy + 30);
        ctx.lineTo(cx - 3, cy);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 13, cy + 24);
        ctx.lineTo(cx + 13, cy + 24);
        ctx.lineTo(cx, cy + 10);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx - 12, cy - 22);
        ctx.lineTo(cx + 12, cy - 22);
        ctx.lineTo(cx, cy - 10);
        ctx.closePath();
        ctx.fill();
      } else {
        const sym = kind === 'unknown' ? '?' : '!';
        ctx.font = `700 78px ${SANS}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sym, cx, cy + 4);
      }
    },
    { text: true },
  );
}

/** Small white code glyph (tinted by sprite color) for typing particles. */
export function glyphTexture(glyph: string): THREE.CanvasTexture {
  return canvasTexture(
    `glyph-${glyph}`,
    128,
    64,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.font = `700 40px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(glyph, w / 2, h / 2 + 2);
    },
    { text: true },
  );
}

/* ------------------------------- Wall decor ------------------------------- */

/** A knight's tour of the 8 × 8 board: always the square with the fewest ways out. */
export function knightsTour(): [number, number][] {
  const moves = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  const seen = new Set(['0,0']);
  const next = ([x, y]: [number, number]) =>
    moves.map(([a, b]): [number, number] => [x + a, y + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < 8 && b < 8 && !seen.has(`${a},${b}`));
  const path: [number, number][] = [[0, 0]];
  for (;;) {
    const options = next(path[path.length - 1]);
    if (!options.length) return path;
    options.sort((p, q) => next(p).length - next(q).length);
    path.push(options[0]);
    seen.add(options[0].join());
  }
}

/** Puzzles and proofs on the walls. */
export function posterTexture(variant: number): THREE.CanvasTexture {
  return canvasTexture(`poster-${variant}`, 512, 704, (ctx, w, h) => {
    const paper = '#d8c9ab';
    const ink = '#241f1a';
    ctx.fillStyle = variant % 3 === 1 ? PALETTE.clay : paper;
    ctx.fillRect(0, 0, w, h);
    switch (variant % 3) {
      case 0: {
        // a knight's tour
        const s = 52;
        const x0 = (w - 8 * s) / 2;
        const y0 = 100;
        for (let i = 0; i < 64; i++) {
          const x = i % 8;
          const y = Math.floor(i / 8);
          if ((x + y) % 2) continue;
          ctx.fillStyle = 'rgba(36,31,26,0.16)';
          ctx.fillRect(x0 + x * s, y0 + y * s, s, s);
        }
        const tour = knightsTour();
        ctx.strokeStyle = PALETTE.terracotta;
        ctx.lineWidth = 6;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (const [x, y] of tour) ctx.lineTo(x0 + (x + 0.5) * s, y0 + (y + 0.5) * s);
        ctx.stroke();
        for (const [x, y] of [tour[0], tour[tour.length - 1]]) {
          ctx.fillStyle = ink;
          ctx.beginPath();
          ctx.arc(x0 + (x + 0.5) * s, y0 + (y + 0.5) * s, 14, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = ink;
        ctx.fillRect(x0, 580, 8 * s, 26);
        break;
      }
      case 1:
        ctx.strokeStyle = paper;
        ctx.lineWidth = 30;
        truchet(ctx, 0, 0, 6, 9, 86, 5);
        break;
      default: {
        // Pythagoras: the squares on the three sides
        ctx.save();
        ctx.translate(196, 400);
        const [a, b] = [120, 160];
        ctx.fillStyle = PALETTE.terracotta;
        ctx.fillRect(-a, -a, a, a);
        ctx.fillStyle = PALETTE.tealDark;
        ctx.fillRect(0, 0, b, b);
        ctx.fillStyle = PALETTE.mustard;
        ctx.beginPath();
        for (const [x, y] of [[0, -a], [b, 0], [b + a, -b], [a, -a - b]]) ctx.lineTo(x, y);
        ctx.fill();
        ctx.fillStyle = ink;
        ctx.beginPath();
        for (const [x, y] of [[0, 0], [b, 0], [0, -a]]) ctx.lineTo(x, y);
        ctx.fill();
        ctx.restore();
      }
    }
  });
}

export function clockFaceTexture(): THREE.CanvasTexture {
  return canvasTexture('clock-face', 256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.arc(cx, cy, 124, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.cream;
    ctx.fill();
    ctx.strokeStyle = PALETTE.graphite;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r0 = i % 3 === 0 ? 88 : 98;
      ctx.lineWidth = i % 3 === 0 ? 8 : 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
      ctx.lineTo(cx + Math.sin(a) * 112, cy - Math.cos(a) * 112);
      ctx.stroke();
    }
  });
}

/** Meeting room TV: a tiny dashboard (bars + line in brand colors). */
export function tvTexture(): THREE.CanvasTexture {
  return canvasTexture(
    'tv',
    512,
    292,
    (ctx, w, h) => {
      ctx.fillStyle = '#0f1210';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1c201d';
      ctx.fillRect(0, 0, w, 40);
      ctx.font = `600 20px ${SANS}`;
      ctx.fillStyle = '#e7eae7';
      ctx.fillText('Sprint board', 18, 27);
      ctx.fillStyle = BRAND;
      ctx.beginPath();
      ctx.arc(w - 24, 20, 7, 0, Math.PI * 2);
      ctx.fill();
      const colors = ['#77DD77', '#7FB8FF', '#FFB36B', '#E58CFF', '#6EE7D8', '#FFE07A'];
      const vals = [0.55, 0.8, 0.4, 0.68, 0.9, 0.6];
      vals.forEach((v, i) => {
        const bh = v * 150;
        ctx.fillStyle = colors[i];
        ctx.fillRect(30 + i * 42, 250 - bh, 28, bh);
      });
      ctx.strokeStyle = BRAND;
      ctx.lineWidth = 4;
      ctx.beginPath();
      const pts = [0.3, 0.42, 0.38, 0.6, 0.55, 0.72, 0.85];
      pts.forEach((v, i) => {
        const x = 300 + i * 32;
        const y = 250 - v * 160;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.fillStyle = '#9aa29a';
      ctx.font = `500 14px ${MONO}`;
      ctx.fillText('velocity ↑ 12%', 300, 272);
    },
    { text: true },
  );
}
