import { useEffect, useState } from "react";

import type { SpotWithMetrics } from "../../app/types";
import { nextEventRunningChange } from "../spots/eventTime";

// setTimeout takes at most a 32 bit delay; a later change waits for the next
// list of posts, which starts the clock again.
const MAX_WAIT_MS = 2 ** 31 - 1;
// Past the moment itself, so the redraw never lands a tick before it.
const LATE_MS = 500;

/** When the next pin changes its face by time alone, or null. */
export const nextPinChangeAt = (spots: SpotWithMetrics[], now: number): number | null => {
  let next: number | null = null;
  for (const spot of spots) {
    const at = nextEventRunningChange(spot, now);
    if (at !== null && (next === null || at < next)) next = at;
  }
  return next;
};

// Pins are drawn from the time of their last layout. A meetup that starts
// (its face turns to "teraz") or stops running changes with no new data, so
// this counts up at that moment and the pins are drawn again.
export function usePinClock(spots: SpotWithMetrics[]): number {
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const now = Date.now();
    const next = nextPinChangeAt(spots, now);
    if (next === null) return;
    const timer = setTimeout(() => setClock((value) => value + 1), Math.min(next - now + LATE_MS, MAX_WAIT_MS));
    return () => clearTimeout(timer);
  }, [clock, spots]);
  return clock;
}
