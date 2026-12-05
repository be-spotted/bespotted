import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from "react";

import type { Spot } from "../../../app/types";
import type { FeedListOptions } from "./feedLoad";
import type { MapCoverage } from "./mapSpotStore";
import { areSpotListsEqual } from "../../spots/spotList";
import { normalizeSpotList } from "../../spots/storage";

export type SpotListInput = {
  // The feed list goes into the map's post store, so the map keeps what it
  // showed (useMapSpotStore).
  ingestSpots: (next: Spot[], coverage: MapCoverage | null) => void;
  pruneMapSpots: () => void;
  setSpots: Dispatch<SetStateAction<Spot[]>>;
  spots: Spot[];
  writeSpotCache: (items: Spot[]) => Promise<void>;
};

export function useSpotList({ ingestSpots, pruneMapSpots, setSpots, spots, writeSpotCache }: SpotListInput) {
  const spotsRef = useRef<Spot[]>([]);

  useEffect(() => {
    spotsRef.current = spots;
  }, [spots]);

  // `coverage`: what a loaded page proves about the place it was asked for,
  // so the map can drop the posts it shows as gone.
  const applySpotList = useCallback((items: Spot[], options?: FeedListOptions) => {
    const next = normalizeSpotList(items);
    if (options?.cache) void writeSpotCache(next);
    if (!areSpotListsEqual(spotsRef.current, next)) spotsRef.current = next;
    ingestSpots(next, options?.coverage ?? null);
    return next;
  }, [ingestSpots, writeSpotCache]);

  useEffect(() => {
    const pruneExpiredSpots = () => {
      pruneMapSpots();
      const next = normalizeSpotList(spotsRef.current);
      if (areSpotListsEqual(spotsRef.current, next)) return;
      spotsRef.current = next;
      setSpots(next);
      void writeSpotCache(next);
    };
    pruneExpiredSpots();
    const timer = setInterval(pruneExpiredSpots, 60000);
    return () => clearInterval(timer);
  }, [pruneMapSpots, setSpots, writeSpotCache]);

  return { applySpotList, spotsRef };
}
