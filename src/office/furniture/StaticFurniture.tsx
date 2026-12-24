import { useEffect, useMemo } from 'react';
import { Kit } from './kit.ts';
import { buildReviewDesk } from './reviewDesk.ts';
import { buildRoom } from './room.ts';
import { buildWorkspace } from './workspace.ts';
import { buildZones } from './zones.ts';
import { OnWall } from '../walls.tsx';

/** All static furniture, batched into a few dozen InstancedMeshes. */
export function StaticFurniture({ detail, glow }: { detail: boolean; glow: number }) {
  const parts = useMemo(() => {
    const kit = new Kit({ detail, glow });
    buildRoom(kit);
    buildWorkspace(kit);
    buildZones(kit);
    buildReviewDesk(kit);
    return kit.build();
  }, [detail, glow]);

  useEffect(() => () => parts.forEach((p) => p.mesh.dispose()), [parts]);

  const of = (wall: (typeof parts)[number]['wall']) => parts.filter((p) => p.wall === wall).map((p) => <primitive key={p.mesh.uuid} object={p.mesh} />);

  return (
    <group name="static-furniture">
      {of(null)}
      <OnWall side="back">{of('back')}</OnWall>
      <OnWall side="left">{of('left')}</OnWall>
    </group>
  );
}
