import { useEffect, useMemo, useState } from "react";

import type { SpotWithMetrics } from "../../app/types";
import { pinOutMotion } from "../../ui/tokens/pinOutMotion";

type Expiring = Pick<SpotWithMetrics, "id" | "expiresAt">;

// setTimeout takes at most a 32 bit delay; a later end waits for the next
// list of posts, which starts the clock again.
const MAX_WAIT_MS = 2 ** 31 - 1;
// Past the moment itself, so the list is read after it.
const LATE_MS = 100;

const endOf = (spot: Expiring) => {
  const end = spot.expiresAt ? new Date(spot.expiresAt).getTime() : Number.NaN;
  return Number.isFinite(end) ? end : null;
};

/** When the next of these posts ends, or null. */
export const nextExpiryAt = (spots: Expiring[], now: number): number | null => {
  let next: number | null = null;
  for (const spot of spots) {
    const end = endOf(spot);
    if (end !== null && end > now && (next === null || end < next)) next = end;
  }
  return next;
};

/** The posts whose time has not ended; the same list when none has. */
export const livePins = <Spot extends Expiring>(spots: Spot[], now: number): Spot[] => {
  const live = spots.filter((spot) => (endOf(spot) ?? Number.POSITIVE_INFINITY) > now);
  return live.length === spots.length ? spots : live;
};

/** The posts that ended just now, in time for their pins to be seen going out. */
export const justEnded = (spots: Expiring[], now: number): string[] =>
  spots.filter((spot) => {
    const end = endOf(spot);
    return end !== null && end <= now && now - end <= pinOutMotion.lateMs;
  }).map((spot) => spot.id);

// The pins going out right now: their copies sink instead of fading
// (useGroupTransitions asks, groupTransitions draws).
export function createPinExpiry() {
  const until = new Map<string, number>();
  return {
    mark: (ids: string[], now: number) => {
      for (const [id, end] of until) if (end <= now) until.delete(id);
      for (const id of ids) until.set(id, now + pinOutMotion.lateMs);
    },
    goingOut: (id: string, now: number) => (until.get(id) ?? 0) > now,
  };
}

export const pinExpiry = createPinExpiry();

/** How a pin going out is drawn `share` of the way: scaled from its tip, and how much of it shows. */
export const pinOutFrame = (share: number) => {
  "worklet";
  const { drawIn, fadeFromShare } = pinOutMotion;
  const t = Math.min(1, Math.max(0, share));
  if (t <= drawIn.share) {
    const part = t / drawIn.share;
    return { scale: [1 + (drawIn.x - 1) * part, 1 + (drawIn.y - 1) * part] as const, alpha: 1 };
  }
  // Ease in: it gathers speed on the way down, as the landing lost it.
  const down = ((t - drawIn.share) / (1 - drawIn.share)) ** 2;
  return {
    scale: [drawIn.x * (1 - down), drawIn.y * (1 - down)] as const,
    alpha: t <= fadeFromShare ? 1 : 1 - (t - fadeFromShare) / (1 - fadeFromShare),
  };
};

// The map list is cut to live posts when it loads. A post that ends while the
// map is open would keep its pin until the next load, so this takes it off at
// its moment, and names it to the transitions so its pin is seen going out.
export function useLivePins(spots: SpotWithMetrics[]): SpotWithMetrics[] {
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const now = Date.now();
    const next = nextExpiryAt(spots, now);
    if (next === null) return;
    const timer = setTimeout(() => {
      const at = Date.now();
      pinExpiry.mark(justEnded(spots, at), at);
      setClock((value) => value + 1);
    }, Math.min(next - now + LATE_MS, MAX_WAIT_MS));
    return () => clearTimeout(timer);
  }, [clock, spots]);
  // The clock is the reason to read the time again.
  return useMemo(() => livePins(spots, Date.now()), [clock, spots]);
}
