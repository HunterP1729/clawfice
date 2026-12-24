import { useOfficeStore } from '../state/store.ts';
import { CameraRig } from './camera/CameraRig.tsx';
import { Characters } from './characters/Characters.tsx';
import { CollisionLinks } from './collisions/CollisionLinks.tsx';
import { PostFX } from './effects/PostFX.tsx';
import { Door, PingPongBall, ServerLeds, Steam } from './furniture/Animated.tsx';
import { Floor } from './furniture/Floor.tsx';
import { Screens } from './furniture/Screens.tsx';
import { StaticFurniture } from './furniture/StaticFurniture.tsx';
import { RoadmapBoard } from './furniture/RoadmapBoard.tsx';
import { WallDecor } from './furniture/WallDecor.tsx';
import { Windows } from './furniture/Windows.tsx';
import { AgentMonitor } from './fp/AgentMonitor.tsx';
import { FirstPersonRig } from './fp/FirstPersonRig.tsx';
import { Lights } from './Lights.tsx';
import { BACKGROUND } from './materials.ts';
import { BreakArea } from './break/BreakArea.tsx';
import { IdeaHologram } from './ideas/IdeaHologram.tsx';
import { Receipts } from './receipts/Receipts.tsx';
import { useScene } from './runtime.ts';
import { Talks } from './talk/Talks.tsx';

/** The whole office diorama. Must be rendered inside <Canvas> with a SceneContext provider. */
export function Scene() {
  const { config, variant } = useScene();
  const deselect = () => useOfficeStore.getState().select(null);
  return (
    <>
      <color attach="background" args={[BACKGROUND]} />
      <Lights config={config} />
      <CameraRig />
      <StaticFurniture detail={config.detail} glow={config.glow} />
      <Floor onEmptyClick={deselect} />
      <Windows glow={config.glow} />
      <WallDecor glow={config.glow} />
      <RoadmapBoard />
      <Screens glow={config.glow} />
      <ServerLeds glow={config.glow} />
      <Steam />
      <Door />
      <PingPongBall />
      <BreakArea />
      <Characters />
      <CollisionLinks />
      <Talks />
      <Receipts />
      <IdeaHologram />
      {variant === 'app' && <FirstPersonRig />}
      {variant === 'app' && <AgentMonitor />}
      {config.postFx && <PostFX vignette={variant === 'app'} />}
    </>
  );
}
