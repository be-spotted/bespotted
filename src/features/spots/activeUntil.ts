import { MAX_SPOT_TTL_HOURS } from "../../lib/configConstants";
import {
  ceilToStep,
  clampTime,
  HOUR_MS,
  steppedRange,
  type TimeRange,
} from "../../lib/dateTimeMath";

export type ActiveUntilProblem = "too_soon" | "too_far";

// "Active until": the person picks when the post ends, the server takes whole
// hours from the moment it publishes and clamps them to 1 hour through 31 days.

export function activeUntilRange(start: number): TimeRange {
  return { min: start + HOUR_MS, max: start + MAX_SPOT_TTL_HOURS * HOUR_MS };
}

/** The lifetime sent to the server: the nearest whole hour within its limits. */
export function ttlHoursUntil(start: number, end: number): number {
  const hours = Math.round((end - start) / HOUR_MS);
  return Math.min(Math.max(hours, 1), MAX_SPOT_TTL_HOURS);
}

export function activeUntilProblem(start: number, end: number): ActiveUntilProblem | null {
  const { min, max } = activeUntilRange(start);
  if (!(end >= min)) return "too_soon";
  if (end > max) return "too_far";
  return null;
}

/** The end the custom picker opens with for a lifetime, on its minute grid. */
export function endForHours(start: number, hours: number, step: number): number {
  const offered = steppedRange(activeUntilRange(start), step);
  return clampTime(ceilToStep(start + hours * HOUR_MS, step), offered);
}

/**
 * When the publish time moves, the end stays while it still fits. When it no
 * longer does, it moves along so the post keeps the same lifetime.
 */
export function endAfterStartMove(previousStart: number, nextStart: number, end: number): number {
  if (!activeUntilProblem(nextStart, end)) return end;
  return nextStart + ttlHoursUntil(previousStart, end) * HOUR_MS;
}
