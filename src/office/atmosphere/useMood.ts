import { useContext, useEffect, useState } from 'react';
import { useOfficeStore } from '../../state/store.ts';
import { STOPS, useTourStop } from '../camera/tour.ts';
import { SceneContext } from '../runtime.ts';
import { resolveMood, type Mood } from './mood.ts';

/** Current mood; in "auto" it follows the clock (checked once a minute). On the landing page, that of the stop. */
export function useMood(): Mood {
  const setting = useOfficeStore((s) => s.settings.lighting);
  const onTour = useContext(SceneContext)?.variant === 'preview';
  const stop = useTourStop((s) => s.stop);
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => {
    if (setting !== 'auto') return;
    const update = () => setHour(new Date().getHours());
    update();
    const id = setInterval(update, 60_000);
    return () => clearInterval(id);
  }, [setting]);
  return onTour ? STOPS[stop].mood : resolveMood(setting, hour);
}
