import { useCallback, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";

import type { Spot } from "../../../app/types";
import { reuseSpotMetrics, type SpotMetricsEntry } from "./spotMetrics";

import {
  dropMapSpots,
  editFeed,
  emptyMapSpots,
  forMapFeed,
  ingestCityPoints,
  ingestFeed,
  ingestMapCards,
  ingestMapOnly,
  ingestMapPoints,
  pruneMapSpots,
  resetMapSpots,
  type MapCoverage,
  type MapSpotState,
} from "./mapSpotStore";

const NONE: ReadonlySet<string> = new Set();

// The feed list and the map's posts in one state, so every change to the feed
// list reaches the map in the same update. Memory only: nothing of it is
// stored.
export function useMapSpotStore() {
  const [store, setStore] = useState(emptyMapSpots);
  // Set only while a feed edit runs, so the spot cache it saves keeps the
  // feed's own posts and never the map-only ones.
  const editingMapOnly = useRef<ReadonlySet<string>>(NONE);
  const update = useCallback(
    (change: (current: MapSpotState, now: number) => MapSpotState) =>
      setStore((current) => change(current, Date.now())),
    [],
  );
  const setSpots = useCallback<Dispatch<SetStateAction<Spot[]>>>(
    (action) =>
      update((current, now) => {
        editingMapOnly.current = current.mapOnlyIds;
        try {
          return editFeed(current, action, now);
        } finally {
          editingMapOnly.current = NONE;
        }
      }),
    [update],
  );
  const actions = useMemo(
    () => ({
      ingestSpots: (next: Spot[], coverage: MapCoverage | null) =>
        update((current, now) => ingestFeed(current, next, coverage, now)),
      ingestMapSpots: (page: Spot[], coverage: MapCoverage) =>
        update((current, now) => ingestMapOnly(current, page, coverage, now)),
      ingestMapPoints: (points: Spot[], coverage: MapCoverage) =>
        update((current, now) => ingestMapPoints(current, points, coverage, now)),
      ingestCityPoints: (points: Spot[], coverage: MapCoverage) =>
        update((current, now) => ingestCityPoints(current, points, coverage, now)),
      ingestMapCards: (cards: Spot[]) => update((current, now) => ingestMapCards(current, cards, now)),
      dropMapSpots: (ids: ReadonlySet<string>) => update((current, now) => dropMapSpots(current, ids, now)),
      keepMapSpotsFor: (identity: string) => update((current, now) => forMapFeed(current, identity, now)),
      pruneMapSpots: () => update((current, now) => pruneMapSpots(current, now)),
      resetMapSpots: () => update((current, now) => resetMapSpots(current, now)),
      isMapOnlySpot: (id: string) => editingMapOnly.current.has(id),
    }),
    [update],
  );
  return { spots: store.feed, setSpots, mapSpots: store.spots, ...actions };
}

// The map's posts with the feed's metrics, rebuilt only when they change.
export function useMapSpotMetrics({ mapSpots, distanceKm }: { mapSpots: Spot[]; distanceKm: (spot: Spot) => number }) {
  const entries = useRef<ReadonlyMap<string, SpotMetricsEntry>>(new Map());
  const mapSpotsWithMetrics = useMemo(() => {
    const reused = reuseSpotMetrics(mapSpots, distanceKm, entries.current);
    entries.current = reused.entries;
    return reused.list;
  }, [distanceKm, mapSpots]);
  const mapSpotsById = useMemo(
    () => new Map(mapSpotsWithMetrics.map((spot) => [spot.id, spot])),
    [mapSpotsWithMetrics],
  );
  return { mapSpotsWithMetrics, mapSpotsById };
}
