import { useCallback, useEffect, useRef } from "react";

import type { Spot, SpotWithMetrics } from "../../../app/types";
import { ApiRequestError } from "../../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../../lib/api/client";
import { normalizeSpotList } from "../../spots/storage";

import { isMapPoint } from "./mapSpotStore";

// The web's hover store (webapp spotHover.ts); the app has no hover.
type HoverStore = {
  get: () => { id: string; source: string } | null;
  subscribe: (listener: () => void) => () => void;
};

// There is no route that reads several posts by id, so cards load one by one,
// a few at a time, well inside the API's rate limits.
const PARALLEL_CARDS = 4;

type MapSpotCardsInput = {
  api: BespottedApi;
  readOnlyGuest: boolean;
  ingestMapCards: (cards: Spot[]) => void;
  dropMapSpots: (ids: ReadonlySet<string>) => void;
  makeSpotWithMetrics: (spot: Spot) => SpotWithMetrics;
  mapSpotsById: ReadonlyMap<string, SpotWithMetrics>;
};

// Loads the full card of a post the map knows only by its point, when
// something is about to show it: a pin opened or hovered, a group panel row.
export function useMapSpotCards({
  api,
  readOnlyGuest,
  ingestMapCards,
  dropMapSpots,
  makeSpotWithMetrics,
  mapSpotsById,
}: MapSpotCardsInput) {
  const inFlight = useRef(new Map<string, Promise<Spot | null>>());
  const running = useRef(0);
  const waiting = useRef<(() => void)[]>([]);
  const audience = useRef(readOnlyGuest);
  // Signing in or out starts the map over, and cards read for the other
  // audience must not land in it.
  useEffect(() => {
    audience.current = readOnlyGuest;
    inFlight.current.clear();
  }, [readOnlyGuest]);

  const loadOne = useCallback(
    async (id: string) => {
      const guest = audience.current;
      if (running.current >= PARALLEL_CARDS) await new Promise<void>((resolve) => waiting.current.push(resolve));
      running.current += 1;
      try {
        const card = normalizeSpotList([await api.spots.get(id, { guest })])[0] ?? null;
        if (guest !== audience.current) return null;
        if (card) ingestMapCards([card]);
        return card;
      } catch (error) {
        if (guest === audience.current && error instanceof ApiRequestError && error.status === 404) {
          dropMapSpots(new Set([id]));
        }
        return null;
      } finally {
        running.current -= 1;
        waiting.current.shift()?.();
        inFlight.current.delete(id);
      }
    },
    [api, dropMapSpots, ingestMapCards],
  );

  const loadMapSpotCards = useCallback(
    (ids: string[]) =>
      Promise.all(
        ids.map((id) => {
          let pending = inFlight.current.get(id);
          if (!pending) {
            pending = loadOne(id);
            inFlight.current.set(id, pending);
          }
          return pending;
        }),
      ),
    [loadOne],
  );

  // A point gives way to its card before anything opens it.
  const withMapCard = useCallback(
    (spot: SpotWithMetrics, open: (full: SpotWithMetrics) => void) => {
      if (!isMapPoint(spot)) {
        open(spot);
        return;
      }
      void loadMapSpotCards([spot.id]).then(([card]) => {
        if (card) open(makeSpotWithMetrics(card));
      });
    },
    [loadMapSpotCards, makeSpotWithMetrics],
  );

  const latestSpots = useRef(mapSpotsById);
  latestSpots.current = mapSpotsById;
  // Hovering a pin shows its card beside it, so its card loads on hover.
  const loadHoveredCard = useCallback(
    (hover: HoverStore) =>
      hover.subscribe(() => {
        const hovered = hover.get();
        const spot = hovered?.source === "map" ? latestSpots.current.get(hovered.id) : null;
        if (spot && isMapPoint(spot)) void loadMapSpotCards([spot.id]);
      }),
    [loadMapSpotCards],
  );

  return { loadMapSpotCards, withMapCard, loadHoveredCard };
}
