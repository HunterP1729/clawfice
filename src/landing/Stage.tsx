/** The live office behind the tour, loaded on its own so that the first paint never waits for it. */
import OfficeCanvas from '../office/OfficeCanvas.tsx';
import { useTourStop } from '../office/camera/tour.ts';
import { useDataSource } from '../data/useDataSource.ts';

/** Clashes stay, so that there is one to see at the clash stop. */
const ENGINE = { collisionWindowMs: 10 * 60_000 };

export default function Stage() {
  useDataSource('demo', ENGINE);
  const far = useTourStop((s) => s.stop === 0);
  return <OfficeCanvas variant="preview" className={`site-stage absolute! inset-0 ${far ? 'is-far' : ''}`} />;
}
