import { useMemo, useRef, type ComponentRef } from 'react';
import { Html, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import type { Collision } from '../../../shared/protocol.ts';
import { useT } from '../../i18n/index.ts';
import { matchesFilters, useOfficeStore } from '../../state/store.ts';
import type { AgentSim } from '../characters/crowd.ts';
import { animationsOn, animSpeed, useScene } from '../runtime.ts';
import { arcPoint, linkPairs } from './arc.ts';

const SEGMENTS = 28;
const COLOR = '#ff4d4d';
/** Separate worktrees: nothing is overwritten, but the merge may conflict. */
const MERGE_COLOR = '#b9a5ff';
const PLACEHOLDER = Array.from({ length: SEGMENTS + 1 }, (_, i): [number, number, number] => [i / SEGMENTS, 0, 0]);

/** Arcs between characters that recently changed the same file: red, or violet across worktrees. */
export function CollisionLinks() {
  const collisions = useOfficeStore((s) => s.collisions);
  const agents = useOfficeStore((s) => s.agents);
  const filters = useOfficeStore((s) => s.filters);
  const links = useMemo(
    () =>
      collisions.flatMap((c) => {
        const visible = c.agentKeys.filter((k) => agents[k] && matchesFilters(agents[k], filters));
        return linkPairs(visible).map(([a, b], i) => ({ id: `${c.id}:${a}:${b}`, a, b, collision: c, labelled: i === 0 }));
      }),
    [collisions, agents, filters],
  );
  return (
    <group name="collisions">
      {links.map((l) => (
        <CollisionLink key={l.id} a={l.a} b={l.b} collision={l.collision} labelled={l.labelled} />
      ))}
    </group>
  );
}

function CollisionLink({ a, b, collision, labelled }: { a: string; b: string; collision: Collision; labelled: boolean }) {
  const t = useT();
  const color = collision.merge ? MERGE_COLOR : COLOR;
  const { crowd } = useScene();
  const line = useRef<ComponentRef<typeof Line>>(null);
  const label = useRef<THREE.Group>(null);
  const flat = useMemo(() => new Float32Array((SEGMENTS + 1) * 3), []);

  // Default priority: runs after the crowd simulation step (see Characters.tsx).
  useFrame((_, delta) => {
    const l = line.current;
    if (!l) return;
    const from = crowd.get(a);
    const to = crowd.get(b);
    l.visible = !!from && !!to;
    if (label.current) label.current.visible = l.visible;
    if (!from || !to) return;
    const p = headOf(from);
    const q = headOf(to);
    for (let i = 0; i <= SEGMENTS; i++) flat.set(arcPoint(p, q, i / SEGMENTS), i * 3);
    l.geometry.setPositions(flat);
    l.computeLineDistances();
    if (animationsOn()) l.material.dashOffset -= delta * animSpeed() * 0.8;
    label.current?.position.set(...arcPoint(p, q, 0.5));
  });

  return (
    <>
      <Line
        ref={line}
        points={PLACEHOLDER}
        color={color}
        lineWidth={3.5}
        dashed
        dashSize={0.32}
        gapSize={0.14}
        transparent
        depthTest={false}
        toneMapped={false}
        renderOrder={20}
        frustumCulled={false}
      />
      {labelled && (
        <group ref={label}>
          <Html zIndexRange={[9, 5]} pointerEvents="none">
            <div
              className="flex -translate-x-1/2 -translate-y-[140%] items-center gap-1 rounded-md border bg-ink-950/90 px-2 py-1 font-mono text-[10px] leading-none whitespace-nowrap select-none"
              style={{ color, borderColor: color }}
            >
              <span aria-hidden="true">{collision.merge ? '⑂' : '⚠'}</span>
              {collision.fileName ?? t('app.collision.sameFile')}
              {collision.merge && <span className="opacity-80">· {t('app.collision.merge.title')}</span>}
            </div>
          </Html>
        </group>
      )}
    </>
  );
}

function headOf(s: AgentSim): [number, number, number] {
  return [s.x, 1.5 - 0.35 * s.sit, s.z];
}
