import { useOfficeStore } from '../state/store.ts';
import { CameraRig } from './camera/CameraRig.tsx';
import { TourRig } from './camera/TourRig.tsx';
import { Characters } from './characters/Characters.tsx';
import { CollisionLinks } from './collisions/CollisionLinks.tsx';
import { PostFX } from './effects/PostFX.tsx';
import { Door, PingPongBall, ServerLeds, Steam } from './furniture/Animated.tsx';
import { Floor } from './furniture/Floor.tsx';
import { Screens } from './furniture/Screens.tsx';
import { StaticFurniture } from './furniture/StaticFurniture.tsx';
import { RoadmapBoard } from './furniture/RoadmapBoard.tsx';
import { WallDecor } from './furniture/WallDecor.tsx';
import { Ticker } from './furniture/Ticker.tsx';
import { WallLogo } from './furniture/WallLogo.tsx';
import { Windows } from './furniture/Windows.tsx';
import { AgentMonitor } from './fp/AgentMonitor.tsx';
import { FirstPersonRig } from './fp/FirstPersonRig.tsx';
import { Lights } from './Lights.tsx';
import { Atmosphere } from './atmosphere/Atmosphere.tsx';
import { MOODS } from './atmosphere/mood.ts';
import { LightWells } from './atmosphere/LightWells.tsx';
import { RoomShell } from './atmosphere/RoomShell.tsx';
import { useMood } from './atmosphere/useMood.ts';
import { AdaptiveResolution } from './AdaptiveResolution.tsx';
import { ShadowThrottle } from './ShadowThrottle.tsx';
import { BreakArea } from './break/BreakArea.tsx';
import { IdeaHologram } from './ideas/IdeaHologram.tsx';
import { Palace } from './Palace.tsx';
import { PerfOverlay, perfEnabled } from './PerfOverlay.tsx';
import { Receipts } from './receipts/Receipts.tsx';
import { ReviewDesk } from './review/ReviewDesk.tsx';
import { useScene } from './runtime.ts';
import { Talks } from './talk/Talks.tsx';
import { useStar } from './mole/house.ts';
import { MoleStage, TourMole } from './mole/MoleStage.tsx';
import { OnWall } from './walls.tsx';

/** The whole office diorama. Must be rendered inside <Canvas> with a SceneContext provider. */
export function Scene() {
  const { config, variant } = useScene();
  const mood = useMood();
  const onStage = useStar((s) => s.star !== null);
  const deselect = () => useOfficeStore.getState().select(null);
  return (
    <>
      <color attach="background" args={[MOODS[mood].background]} />
      <Lights config={config} mood={mood} />
      <Atmosphere mood={mood} />
      <RoomShell mood={mood} glow={config.glow} />
      <LightWells mood={mood} shadows={config.shadows} />
      <AdaptiveResolution />
      {config.shadows && <ShadowThrottle key={mood} />}
      {variant === 'preview' ? <TourRig /> : <CameraRig />}
      {variant === 'preview' && <Palace mood={mood} />}
      <StaticFurniture detail={config.detail} glow={config.glow} />
      <Floor onEmptyClick={deselect} />
      <Windows glow={config.glow} mood={mood} />
      <WallDecor glow={config.glow} />
      <OnWall side="back">
        <WallLogo mood={mood} glow={config.glow} />
      </OnWall>
      <Ticker glow={config.glow} />
      <Screens glow={config.glow} />
      <ServerLeds glow={config.glow} />
      <Steam />
      {perfEnabled() && <PerfOverlay />}
      <OnWall side="left">
        <RoadmapBoard />
        <Door />
      </OnWall>
      <PingPongBall />
      <BreakArea />
      <Characters />
      {!onStage && <CollisionLinks />}
      <Talks />
      {!onStage && <Receipts />}
      <ReviewDesk />
      <IdeaHologram />
      {variant === 'app' ? <MoleStage /> : <TourMole />}
      {variant === 'app' && <FirstPersonRig />}
      {variant === 'app' && <AgentMonitor />}
      {config.postFx && <PostFX vignette={variant === 'app'} />}
    </>
  );
}
