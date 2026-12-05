// Pure parts of the phone sheet motion (sheetMotion.ts), kept free of the DOM
// so they can be tested.

import { sheetFlingMotion } from "@shared/ui/tokens/sheetFlingMotion";
import { BS_EASE_X1, settleCurveY1 } from "@shared/features/map/feed/sheetSettleMath";

import { springSamples } from "../../lib/springEasing";

export {
  isFling,
  rubberBand,
  rubberBandInverse,
  settleDurationMs,
  SHEET_SETTLE_MAX_MS,
  SHEET_SETTLE_MIN_MS,
} from "@shared/features/map/feed/sheetSettleMath";

export type DragSample = { y: number; t: number };

// Pointer moves of the last 80ms give the release speed; a single last move
// is too noisy on a phone. Pixels per second, positive downward.
export function releaseVelocity(samples: readonly DragSample[], windowMs = 80): number {
  const last = samples[samples.length - 1];
  if (!last) return 0;
  const first = samples.find((sample) => last.t - sample.t <= windowMs) ?? last;
  const elapsed = last.t - first.t;
  return elapsed > 0 ? ((last.y - first.y) / elapsed) * 1000 : 0;
}

// --bs-ease, cubic-bezier(0.2, 0, 0, 1), starts at rest. After a fling the
// curve starts at the finger's speed instead, so the sheet does not stall as
// it leaves the finger. `velocity` is in the direction of `distance`.
export function settleEasing(distance: number, velocity: number, durationMs: number): string {
  const y1 = settleCurveY1(distance, velocity, durationMs);
  return `cubic-bezier(${BS_EASE_X1}, ${Number(y1.toFixed(3))}, 0, 1)`;
}

const FLING_SAMPLES = 32;
// A throw released next to its stop would start faster than any curve can show.
const MAX_SPEED = 40;

// The curve of a thrown sheet: a spring that starts at the finger's speed. It
// may pass its stop by `passPx` at most; 0 where the sheet has nowhere to go.
export function flingEasing(distance: number, velocity: number, passPx: number): string {
  const { spring, settleMs } = sheetFlingMotion;
  const speed = Math.min(MAX_SPEED, Math.abs(velocity / distance));
  const limit = 1 + passPx / Math.abs(distance);
  const points = springSamples(spring, settleMs, FLING_SAMPLES, speed).map((point) => Number(Math.min(point, limit).toFixed(4)));
  return `linear(${points.join(", ")})`;
}
