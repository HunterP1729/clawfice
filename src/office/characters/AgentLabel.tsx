import { useEffect, useRef } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import type { AgentSnapshot, AgentState } from '../../../shared/protocol.ts';
import { useT } from '../../i18n/index.ts';
import { useOfficeStore } from '../../state/store.ts';
import { useStar } from '../mole/house.ts';
import type { AgentSim } from './crowd.ts';
import { useLabelLayout, type LabelEntry } from './labelLayout.ts';

const STATE_TEXT: Record<AgentState, string> = {
  available: 'text-state-available',
  working: 'text-state-working',
  waiting: 'text-state-waiting',
  done: 'text-state-done',
  error: 'text-state-error',
  disconnected: 'text-state-disconnected',
  unknown: 'text-state-unknown',
};

const STATE_DOT: Record<AgentState, string> = {
  available: 'bg-state-available',
  working: 'bg-state-working',
  waiting: 'bg-state-waiting',
  done: 'bg-state-done',
  error: 'bg-state-error',
  disconnected: 'bg-state-disconnected',
  unknown: 'bg-state-unknown',
};

const COMPACT_Z: [number, number] = [30, 10];
const EXPANDED_Z: [number, number] = [40, 31];

/** States that need the user's attention keep their text even in the compact tag. */
const LOUD_STATES: ReadonlySet<AgentState> = new Set(['waiting', 'error']);

interface Props {
  agent: AgentSnapshot;
  sim: AgentSim<AgentSnapshot>;
  selected: boolean;
  hovered: boolean;
  /** Anchor height above the floor (character root space). */
  y: number;
}

/**
 * Floating HTML name tag above a character.
 *  - compact (default): color dot, name and a state dot — several agents at one desk cluster
 *    stay readable; waiting/error also keep their state text (they need attention);
 *  - expanded (selected or hovered): name · state text · current tool.
 * Position/scale/opacity are driven by the shared LabelLayout (overlap-free stacking).
 */
export function AgentLabel({ agent, sim, selected, hovered, y }: Props) {
  const t = useT();
  const layout = useLabelLayout();
  const anchor = useRef<THREE.Group>(null);
  const inner = useRef<HTMLDivElement>(null);
  const entry = useRef<LabelEntry | null>(null);
  const resize = useRef<ResizeObserver | null>(null);

  const expanded = selected || hovered;
  const orchestrating = useOfficeStore((s) => agent.kind === 'main' && Object.values(s.agents).some((a) => a.parentKey === agent.key));
  const showState = expanded || !!agent.stuck || LOUD_STATES.has(agent.state);
  const showTool = expanded && agent.state === 'working' && !!agent.currentTool;
  const name = agent.name.length > 22 ? `${agent.name.slice(0, 21)}…` : agent.name;
  // "waiting" already says what to do; otherwise a stuck agent asks for a look.
  const stuck = !!agent.stuck && agent.state !== 'waiting';
  const stateText = stuck ? t('app.stuck.short') : t(`state.${agent.state}`);

  useEffect(
    () => () => {
      if (entry.current && layout) layout.unregister(entry.current);
      entry.current = null;
      resize.current?.disconnect();
    },
    [layout],
  );

  // Register lazily: Html renders its children in a separate root, so the element may appear a frame later.
  useFrame(() => {
    const el = inner.current;
    const a = anchor.current;
    if (!el || !a || !layout) return;
    if (!entry.current) {
      entry.current = layout.register({
        key: agent.key,
        anchor: a,
        el,
        w: el.offsetWidth,
        h: el.offsetHeight,
        loud: () => LOUD_STATES.has(sim.state) || !!sim.data.stuck,
        opacity: () => ((useStar.getState().star ?? agent.key) !== agent.key ? 0 : 1) * sim.fade * (sim.state === 'disconnected' || sim.leaving ? 1.3 : 1),
      });
      // The tag renders in a root of its own, later than this one: measure when it really changes.
      const e = entry.current;
      resize.current = new ResizeObserver(() => {
        e.w = el.offsetWidth;
        e.h = el.offsetHeight;
      });
      resize.current.observe(el);
    }
  });

  return (
    <group ref={anchor} position={[0, y, 0]}>
      {/* Expanded (hovered/selected) tags render above the compact ones. */}
      <Html zIndexRange={expanded ? EXPANDED_Z : COMPACT_Z} pointerEvents="none">
        <div style={{ transform: 'translate(-50%, -100%)' }}>
          <div ref={inner} style={{ transformOrigin: '50% 100%' }} className="flex flex-col items-center">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                // The first-person avatar ("YOU") is not an agent: nothing to select.
                if (useOfficeStore.getState().agents[agent.key]) useOfficeStore.getState().select(agent.key);
              }}
              onPointerEnter={() => useOfficeStore.getState().hover(agent.key)}
              onPointerLeave={() => {
                const st = useOfficeStore.getState();
                if (st.hoveredKey === agent.key) st.hover(null);
              }}
              className={`pointer-events-auto flex cursor-pointer select-none items-center gap-1.5 whitespace-nowrap rounded-full border bg-ink-900/90 px-2.5 py-1 font-sans text-[11px] leading-none text-ink-100 shadow-lg shadow-black/40 transition-colors ${
                selected ? 'border-brand/80 ring-1 ring-brand/40' : hovered ? 'border-white/30' : 'border-white/10'
              }`}
              aria-label={`${agent.name} — ${stateText}`}
            >
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: agent.color, boxShadow: `0 0 6px ${agent.color}` }} />
              <span className="font-medium">{name}</span>
              {orchestrating && <span className="font-mono text-[9px] tracking-wide text-brand uppercase">{t('app.agents.orchestrator')}</span>}
              {showState ? (
                <span className={`font-medium ${stuck ? 'text-state-waiting' : STATE_TEXT[agent.state]}`}>· {stateText}</span>
              ) : (
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATE_DOT[agent.state]}`} title={stateText} />
              )}
              {showTool && <span className="max-w-30 truncate font-mono text-[10px] text-ink-300">{agent.currentTool}</span>}
            </button>
            <span className="-mt-px h-1.5 w-px bg-white/25" />
          </div>
        </div>
      </Html>
    </group>
  );
}
