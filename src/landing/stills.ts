/** Pictures of the tour's stops (docs/screenshots/README.md says how to retake them). */
import type { Stop } from '../office/camera/tour.ts';
import clash from './stills/clash.webp';
import mole from './stills/mole.webp';
import overview from './stills/overview.webp';
import proof from './stills/proof.webp';
import replay from './stills/replay.webp';
import review from './stills/review.webp';

export const STILLS: Record<Stop['id'], string> = { overview, proof, clash, review, mole, replay };
