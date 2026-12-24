import { useEffect, useState } from 'react';
import { useOfficeStore } from '../../state/store.ts';
import { resolveMood, type Mood } from './mood.ts';

/** Current mood; in "auto" it follows the clock (checked once a minute). */
export function useMood(): Mood {
  const setting = useOfficeStore((s) => s.settings.lighting);
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => {
    if (setting !== 'auto') return;
    const update = () => setHour(new Date().getHours());
    update();
    const id = setInterval(update, 60_000);
    return () => clearInterval(id);
  }, [setting]);
  return resolveMood(setting, hour);
}
