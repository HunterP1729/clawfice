/**
 * Board-formed concrete. The pattern is laid over the world, not over each object, so pours and
 * tie holes run on across neighbouring parts whatever their size.
 */
import * as THREE from 'three';
import { canvasTexture } from './textures.ts';
import { mulberry32 } from './util/random.ts';

/** Meters covered by one tile of the pattern. */
export const TILE = 4;

export function concretePattern(): THREE.CanvasTexture {
  return canvasTexture(
    'concrete',
    1024,
    1024,
    (ctx, w, h) => {
      const rng = mulberry32(77);
      ctx.fillStyle = '#dcdad6';
      ctx.fillRect(0, 0, w, h);
      // Clouds, wrapped so the tile repeats without a seam.
      const cloud = (x: number, y: number, rx: number, ry: number, rgb: string, a: number) => {
        for (const dx of [-w, 0, w]) {
          for (const dy of [-h, 0, h]) {
            if (x + dx + rx < 0 || x + dx - rx > w || y + dy + ry < 0 || y + dy - ry > h) continue;
            ctx.save();
            ctx.translate(x + dx, y + dy);
            ctx.scale(rx, ry);
            const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
            g.addColorStop(0, `rgba(${rgb},${a})`);
            g.addColorStop(1, `rgba(${rgb},0)`);
            ctx.fillStyle = g;
            ctx.fillRect(-1, -1, 2, 2);
            ctx.restore();
          }
        }
      };
      for (let i = 0; i < 260; i++) {
        const r = 30 + rng() * 150;
        cloud(rng() * w, rng() * h, r * (1 + rng() * 0.6), r, rng() < 0.5 ? '255,255,255' : '62,56,50', 0.05 + rng() * 0.07);
      }
      // Veins of rust and slate, barely there.
      for (let i = 0; i < 14; i++) cloud(rng() * w, rng() * h, 160 + rng() * 260, 8 + rng() * 26, i % 3 === 0 ? '70,95,125' : '165,80,40', 0.1);
      // Boards within each pour, then the joints between pours and the tie holes.
      const pour = h / 3;
      for (let y = 0; y < h; y += pour / 8) {
        ctx.fillStyle = `rgba(40,30,20,${0.02 + rng() * 0.035})`;
        ctx.fillRect(0, y, w, 1);
      }
      for (let r = 0; r < 3; r++) {
        ctx.fillStyle = 'rgba(30,22,15,0.42)';
        ctx.fillRect(0, r * pour, w, 3);
        ctx.fillStyle = 'rgba(255,250,240,0.25)';
        ctx.fillRect(0, r * pour + 3, w, 2);
        for (let c = 0; c < 2; c++) {
          const x = c * (w / 2) + (r % 2) * (w / 4);
          ctx.fillStyle = 'rgba(30,22,15,0.36)';
          ctx.fillRect(x, r * pour, 3, pour);
          for (const px of [0.12, 0.38]) {
            for (const py of [0.25, 0.75]) {
              ctx.beginPath();
              ctx.arc((x + px * w) % w, (r + py) * pour, 6, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(25,18,12,0.55)';
              ctx.fill();
            }
          }
        }
      }
      for (let i = 0; i < 1500; i++) {
        ctx.fillStyle = `rgba(30,22,15,${rng() * 0.14})`;
        ctx.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1 + rng() * 2);
      }
    },
    { repeat: [1, 1], anisotropy: 8 },
  );
}

/** A new concrete material; works for plain and instanced meshes. */
export function concreteMaterial(color: THREE.ColorRepresentation = '#ffffff', roughness = 0.93): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.concreteMap = { value: concretePattern() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vConcreteP;\nvarying vec3 vConcreteN;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 cp = vec4(transformed, 1.0);
        vec3 cn = objectNormal;
        #ifdef USE_INSTANCING
          cp = instanceMatrix * cp;
          cn = mat3(instanceMatrix) * cn;
        #endif
        vConcreteP = (modelMatrix * cp).xyz;
        vConcreteN = mat3(modelMatrix) * cn;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D concreteMap;\nvarying vec3 vConcreteP;\nvarying vec3 vConcreteN;')
      .replace(
        '#include <map_fragment>',
        `vec3 cw = abs(vConcreteN);
        vec2 cuv = cw.y > max(cw.x, cw.z) ? vConcreteP.xz : (cw.x > cw.z ? vConcreteP.zy : vConcreteP.xy);
        diffuseColor.rgb *= texture2D(concreteMap, cuv / ${TILE.toFixed(1)}).rgb;`,
      );
  };
  m.customProgramCacheKey = () => 'concrete';
  return m;
}

const shared = new Map<string, THREE.MeshStandardMaterial>();

/** One shared material per colour, for meshes outside the furniture kit. */
export function sharedConcrete(color: string): THREE.MeshStandardMaterial {
  let m = shared.get(color);
  if (!m) shared.set(color, (m = concreteMaterial(color)));
  return m;
}
