/** Review desk: a raw concrete block with a bronze tray. Its folders are drawn by review/ReviewDesk.tsx. */
import { PLACES } from '../layout.ts';
import { PALETTE } from '../materials.ts';
import type { Kit } from './kit.ts';

export function buildReviewDesk(kit: Kit): void {
  const { x, z, w, d, h, tray } = PLACES.reviewDesk;
  kit.push(x, 0, z);
  // Recessed foot, so the block seems to float; then the block and a heavier slab on top.
  kit.box('satin', PALETTE.charcoal, w - 0.2, 0.08, d - 0.2, 0, 0.04, 0, { cast: false });
  kit.box('concrete', PALETTE.concrete, w - 0.08, h - 0.2, d - 0.06, 0, 0.08 + (h - 0.2) / 2, 0);
  kit.box('concrete', PALETTE.concreteDark, w, 0.12, d, 0, h - 0.06, 0);
  // Light in the joint under the slab.
  kit.box('glow', PALETTE.strip, w - 0.12, 0.012, 0.01, 0, h - 0.13, d / 2 - 0.024, { cast: false });
  // Bronze tray, open to the front.
  const tw = 0.76;
  const td = 0.56;
  kit.box('metal', PALETTE.walnut, tw, 0.02, td, tray, h + 0.01, 0, { cast: false });
  for (const s of [-1, 1]) kit.box('metal', PALETTE.walnut, 0.02, 0.12, td, tray + (s * tw) / 2, h + 0.06, 0);
  kit.box('metal', PALETTE.walnut, tw, 0.12, 0.02, tray, h + 0.06, -td / 2);
  // A stamp and its pad wait on the other side.
  kit.box('satin', PALETTE.graphite, 0.24, 0.03, 0.16, 0.52, h + 0.015, 0.05, { cast: false });
  kit.box('matte', PALETTE.terracotta, 0.2, 0.006, 0.12, 0.52, h + 0.032, 0.05, { cast: false });
  kit.box('satin', PALETTE.walnutDark, 0.13, 0.05, 0.08, 0.52, h + 0.06, 0.05, { ry: 0.3 });
  kit.cyl('satin', PALETTE.walnutDark, 0.018, 0.025, 0.1, 0.52, h + 0.13, 0.05, { seg: 10 });
  kit.sphere('satin', PALETTE.walnutDark, 0.034, 0.034, 0.034, 0.52, h + 0.19, 0.05, { seg: 12 });
  kit.pop();
}
