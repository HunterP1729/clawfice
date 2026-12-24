/**
 * Proof of done: a folder left on the desk when an agent finishes. Green when tests passed after
 * the last code change, amber when nothing proves the work, red when tests failed.
 * It stays there until the agent starts working again.
 */
import { useMemo } from 'react';
import type { AgentSnapshot, ReceiptStatus } from '../../../shared/protocol.ts';
import { matchesFilters, useOfficeStore } from '../../state/store.ts';
import { DESK, DESKS, yawDir } from '../layout.ts';
import { badgeTexture, type BadgeKind } from '../textures.ts';

const LOOK: Record<ReceiptStatus, { color: string; badge: BadgeKind | null } | null> = {
  'no-changes': null,
  'docs-only': { color: '#9fb4c8', badge: null },
  verified: { color: '#5fd16a', badge: 'done' },
  failed: { color: '#ff5f5f', badge: 'error' },
  unclear: { color: '#ffb020', badge: 'unproven' },
  stale: { color: '#ffb020', badge: 'unproven' },
  untested: { color: '#ffb020', badge: 'unproven' },
};

export function Receipts() {
  const agents = useOfficeStore((s) => s.agents);
  const filters = useOfficeStore((s) => s.filters);
  const shown = useMemo(() => Object.values(agents).filter((a) => a.receipt && DESKS[a.deskIndex] && matchesFilters(a, filters)), [agents, filters]);
  return (
    <group name="receipts">
      {shown.map((a) => (
        <Folder key={a.key} agent={a} />
      ))}
    </group>
  );
}

function Folder({ agent }: { agent: AgentSnapshot }) {
  const look = agent.receipt && LOOK[agent.receipt.status];
  if (!look) return null;
  const desk = DESKS[agent.deskIndex];
  const f = yawDir(desk.yaw);
  // On the user's side of the desk, at their left hand.
  const x = desk.x - f.x * 0.16 + f.z * 0.52;
  const z = desk.z - f.z * 0.16 - f.x * 0.52;
  return (
    <group
      position={[x, DESK.height + 0.03, z]}
      rotation={[0, desk.yaw + 0.25, 0]}
      onClick={(e) => {
        e.stopPropagation();
        useOfficeStore.getState().select(agent.key);
      }}
    >
      <mesh castShadow position={[0, 0.012, 0]}>
        <boxGeometry args={[0.4, 0.024, 0.3]} />
        <meshStandardMaterial color={look.color} emissive={look.color} emissiveIntensity={0.25} roughness={0.7} />
      </mesh>
      <mesh position={[-0.1, 0.012, 0.165]}>
        <boxGeometry args={[0.14, 0.024, 0.04]} />
        <meshStandardMaterial color={look.color} emissive={look.color} emissiveIntensity={0.25} roughness={0.7} />
      </mesh>
      <mesh position={[0.02, 0.028, 0]}>
        <boxGeometry args={[0.3, 0.008, 0.22]} />
        <meshStandardMaterial color="#fbf8ef" roughness={0.9} />
      </mesh>
      {look.badge && (
        <sprite position={[0, 0.34, 0]} scale={[0.3, 0.3, 1]} renderOrder={9}>
          <spriteMaterial map={badgeTexture(look.badge)} transparent depthWrite={false} toneMapped={false} />
        </sprite>
      )}
    </group>
  );
}
