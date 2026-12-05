import { mapHoldMotion } from "../../../ui/tokens/mapHoldMotion";

// The web draws the hold ring as an SVG circle of radius 25 with a 3px line
// in a 56px box (webapp useMapHold.ts); the app has no SVG, so the closing
// arc is two half rings turned inside two clipping halves.
export const HOLD_RING = {
  box: mapHoldMotion.ringPx,
  line: 3,
  diameter: 2 * 25 + 3,
} as const;

// How far each half ring is turned, in degrees, `progress` (0 to 1) of the
// way round from the top, clockwise. A half ring at its start turn sits in
// the other half, out of its clip.
export function holdRingTurns(progress: number): { right: number; left: number } {
  "worklet";
  const share = Math.min(1, Math.max(0, progress));
  return {
    right: 45 + 180 * Math.min(1, share * 2),
    left: 225 + 180 * Math.max(0, share * 2 - 1),
  };
}
