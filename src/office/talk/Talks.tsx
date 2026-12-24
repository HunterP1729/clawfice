/**
 * Agent-to-agent talk, acted out. Every talk comes from a real event (a subagent was briefed,
 * a message was sent, a result came back): the orchestrator walks over to the other agent's
 * desk and the words appear above whoever is speaking.
 */
import { useEffect, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import type { AgentSnapshot, Talk } from '../../../shared/protocol.ts';
import { clock } from '../../data/clock.ts';
import { useT } from '../../i18n/index.ts';
import { useOfficeStore } from '../../state/store.ts';
import { handoffText, type Tone } from '../review/handoffText.ts';
import { useScene } from '../runtime.ts';
import { talkLine } from './talkLine.ts';

/** Talks older than this when first seen (tab was hidden) are not replayed. */
const MAX_AGE_MS = 10_000;
/** In a replay minutes pass within a second: a talk that can't start soon is over in the story. */
const REPLAY_MAX_AGE_MS = 5 * 60_000;
const REPLAY_PATIENCE = 4;

export function Talks() {
  const { crowd } = useScene();
  const talks = useOfficeStore((s) => s.talks);
  const seen = useRef(new Set<string>());
  const [speaking, setSpeaking] = useState('');

  useEffect(() => {
    const known = new Set(talks.map((t) => t.id));
    for (const id of seen.current) if (!known.has(id)) seen.current.delete(id);
    const { agents, replay } = useOfficeStore.getState();
    for (const talk of talks) {
      if (seen.current.has(talk.id)) continue;
      seen.current.add(talk.id);
      if (clock.now() - talk.ts > (replay ? REPLAY_MAX_AGE_MS : MAX_AGE_MS)) continue;
      // The orchestrator does the walking, whichever way the message goes.
      const [walker, host] = agents[talk.toKey]?.kind === 'main' ? [talk.toKey, talk.fromKey] : [talk.fromKey, talk.toKey];
      crowd.visit(walker, host, talk.id, replay ? REPLAY_PATIENCE : undefined);
    }
  }, [talks, crowd]);

  useFrame(() => {
    let ids = '';
    for (const s of crowd.list()) if (s.visit?.talking) ids += `${s.visit.id} `;
    if (ids !== speaking) setSpeaking(ids);
  });

  const current = speaking.split(' ').filter(Boolean);
  return (
    <group name="talks">
      {talks
        .filter((t) => current.includes(t.id))
        .map((t) => (
          <TalkBubble key={t.id} talk={t} />
        ))}
    </group>
  );
}

/** Colours that stay readable on the white bubble. */
const VERDICT: Record<Tone, string> = { good: '#1f7a34', warn: '#8a5300', bad: '#b3261e', plain: '#55606a' };

function TalkBubble({ talk }: { talk: Talk }) {
  const t = useT();
  const { crowd } = useScene();
  const root = useRef<THREE.Group>(null);
  const agents = useOfficeStore((s) => s.agents);
  const verdict = talk.kind === 'report' && talk.receipt ? handoffText(talk.receipt) : null;
  const agentOf = (key: string): AgentSnapshot | undefined => agents[key] ?? crowd.get(key)?.data;

  useFrame(() => {
    const speaker = crowd.get(talk.fromKey);
    if (!root.current) return;
    root.current.visible = !!speaker;
    if (speaker) root.current.position.set(speaker.x, 3.1 - 0.5 * speaker.sit, speaker.z);
  });

  return (
    <group ref={root}>
      <Html zIndexRange={[44, 41]} pointerEvents="none">
        <div style={{ transform: 'translate(-50%, -100%)' }} className="flex flex-col items-center">
          <div className="w-max max-w-[220px] rounded-2xl border border-white/15 bg-white/95 px-3 py-2 font-sans text-[12px] leading-snug text-ink-950 shadow-xl shadow-black/50">
            <span className="block text-[10px] font-semibold text-ink-600">{agentOf(talk.fromKey)?.name}</span>
            {talkLine(t, talk, agentOf(talk.toKey))}
            {verdict && (
              <span className="mt-1 block border-t border-black/10 pt-1 text-[11px] font-semibold" style={{ color: VERDICT[verdict.tone] }}>
                {verdict.tone === 'good' ? '✓ ' : verdict.tone === 'plain' ? '' : '⚠ '}
                {t(verdict.key)}
              </span>
            )}
          </div>
          <span className="-mt-px size-0 border-x-8 border-t-8 border-x-transparent border-t-white/95" aria-hidden="true" />
        </div>
      </Html>
    </group>
  );
}
