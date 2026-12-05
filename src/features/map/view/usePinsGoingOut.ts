import { useCallback, useMemo, useRef, useState } from "react";

import type { SpotWithMetrics } from "../../../app/types";
import { pinExpiry, useLivePins } from "../pinExpiry";

type Outgoing = { spot: SpotWithMetrics; shown: boolean };

const NONE: ReadonlyMap<string, Outgoing> = new Map();

export type PinsGoingOut = {
  // What the map's layers draw: the live posts, and an ended one until the
  // copy that plays its going out stands over it.
  mapSpots: SpotWithMetrics[];
  // What the views over the map know: an ended post until its pin is gone,
  // so the open pin can play its own going out.
  overlaySpots: SpotWithMetrics[];
  outgoing: readonly Outgoing[];
  isGoingOut: (id: string) => boolean;
  onShown: (id: string) => void;
  onGone: (id: string) => void;
};

// The map list is cut to live posts at its moment (pinExpiry.ts useLivePins);
// a post that ended just now is kept a moment longer, so its pin is seen
// going out (docs/UI_GUIDELINES.md "Motion and feedback"). The cut renders
// once at the end, once when the copy stands, once when it is gone: never per
// frame. With reduced motion the pin only goes.
export function usePinsGoingOut(spots: SpotWithMetrics[], reduced: boolean): PinsGoingOut {
  const live = useLivePins(spots);
  const [outgoing, setOutgoing] = useState(NONE);
  const lastLive = useRef(live);
  let current = outgoing;
  if (lastLive.current !== live) {
    const before = lastLive.current;
    lastLive.current = live;
    const now = Date.now();
    const kept = new Set(live.map((spot) => spot.id));
    const ended = reduced ? [] : before.filter((spot) => !kept.has(spot.id) && pinExpiry.goingOut(spot.id, now));
    if (ended.length) {
      const next = new Map(outgoing);
      for (const spot of ended) next.set(spot.id, { spot, shown: false });
      current = next;
      setOutgoing(next);
    }
  }

  const update = useCallback((id: string, change: (entry: Outgoing) => Outgoing | null) => {
    setOutgoing((now) => {
      const entry = now.get(id);
      if (!entry) return now;
      const next = new Map(now);
      const changed = change(entry);
      if (changed) next.set(id, changed);
      else next.delete(id);
      return next;
    });
  }, []);
  const onShown = useCallback((id: string) => update(id, (entry) => ({ ...entry, shown: true })), [update]);
  const onGone = useCallback((id: string) => update(id, () => null), [update]);

  return useMemo(() => {
    const entries = [...current.values()];
    const waiting = entries.filter((entry) => !entry.shown).map((entry) => entry.spot);
    return {
      mapSpots: waiting.length ? [...live, ...waiting] : live,
      overlaySpots: entries.length ? [...live, ...entries.map((entry) => entry.spot)] : live,
      outgoing: entries,
      isGoingOut: (id: string) => current.has(id),
      onShown,
      onGone,
    };
  }, [current, live, onGone, onShown]);
}
