import { PLACES } from '../layout.ts';

/** Where the Mole takes its bow: beside the review desk, facing the way the camera looks from. */
export const STAGE = { x: PLACES.reviewDesk.x + 1.5, z: PLACES.reviewDesk.z + 1.5, yaw: Math.PI / 4 } as const;
/** From above, a bow towards the camera is only the top of a head: turn it to the side. */
export const BOW_TURN = -1.15;
