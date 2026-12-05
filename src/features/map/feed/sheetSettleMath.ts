import { sheetFlingMotion } from "../../../ui/tokens/sheetFlingMotion";

// The phone feed sheet's way to a stop, for the web (CSS curves in
// webapp/src/features/map/sheetMotionMath.ts) and the app (worklets in
// useFeedSheet.ts). Heights grow upward; a speed is toward the stop when it
// has the sign of the distance.

export const SHEET_SETTLE_MIN_MS = 180;
export const SHEET_SETTLE_MAX_MS = 260;
// --bs-ease, cubic-bezier(0.2, 0, 0, 1).
export const BS_EASE_X1 = 0.2;

// A short move settles in 180ms, a move across the whole screen in 260ms.
export function settleDurationMs(distance: number, span: number): number {
  "worklet";
  const share = span > 0 ? Math.min(1, Math.abs(distance) / span) : 1;
  return Math.round(SHEET_SETTLE_MIN_MS + (SHEET_SETTLE_MAX_MS - SHEET_SETTLE_MIN_MS) * share);
}

// The y1 of --bs-ease that starts at the finger's speed, so a released sheet
// does not stall as it leaves the finger.
export function settleCurveY1(distance: number, velocity: number, durationMs: number): number {
  "worklet";
  const towardTarget = Math.sign(velocity) === Math.sign(distance) ? Math.abs(velocity) : 0;
  if (!distance || !towardTarget) return 0;
  const slope = (towardTarget * durationMs) / 1000 / Math.abs(distance);
  return Math.min(1, BS_EASE_X1 * slope);
}

// A throw: the sheet left the finger moving toward its stop.
export function isFling(distance: number, velocity: number): boolean {
  "worklet";
  return distance !== 0 && Math.sign(velocity) === Math.sign(distance) && Math.abs(velocity) >= sheetFlingMotion.minVelocity;
}

// How far the sheet goes past its lowest stop for a finger that is `over`
// past it: less and less, never `reachPx`.
export function rubberBand(over: number): number {
  "worklet";
  const { reachPx, pull } = sheetFlingMotion.rubber;
  return over <= 0 ? 0 : (over * reachPx * pull) / (reachPx + pull * over);
}

// The finger's distance for a sheet that is `shown` past its stop, so a
// sheet caught there does not jump.
export function rubberBandInverse(shown: number): number {
  "worklet";
  const { reachPx, pull } = sheetFlingMotion.rubber;
  if (shown <= 0) return 0;
  const held = Math.min(shown, reachPx - 1);
  return (held * reachPx) / (pull * (reachPx - held));
}
