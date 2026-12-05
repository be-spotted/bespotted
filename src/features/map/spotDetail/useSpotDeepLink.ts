import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

import type { AppLanguage, Spot, SpotWithMetrics } from "../../../app/types";
import type { BespottedApi } from "../../../lib/api/client";
import { spotIdFromDeepLink } from "../../../lib/config";
import { MAP_COPY } from "../mapCopy";
import { spotFailureCopy } from "./spotFailureCopy";

export type SpotDeepLinkInput = {
  api: BespottedApi;
  demo: boolean;
  language: AppLanguage;
  makeSpotWithMetrics: (spot: Spot) => SpotWithMetrics;
  // After the notice for a post that did not open, so the web can drop its
  // address and a reload shows the map.
  onLinkFailed?: (spotId: string) => void;
  readOnlyGuest: boolean;
  setSelected: Dispatch<SetStateAction<SpotWithMetrics | null>>;
  setSnack: (message: string) => void;
  showSpot: (spot: SpotWithMetrics) => void;
  spotsById: Map<string, SpotWithMetrics>;
};

export function useSpotDeepLink({
  api,
  demo,
  language,
  makeSpotWithMetrics,
  onLinkFailed,
  readOnlyGuest,
  setSelected,
  setSnack,
  showSpot,
  spotsById,
}: SpotDeepLinkInput) {
  const deepLinkSpotRef = useRef<{
    eventId: number;
    handled: boolean;
    loading: boolean;
    spotId: string;
  } | null>(null);
  const [deepLinkEvent, setDeepLinkEvent] = useState<{
    id: number;
    url: string | null;
  }>({
    id: 0,
    url: null,
  });

  const publishDeepLink = useCallback((url: string) => {
    setDeepLinkEvent((prev) => ({ id: prev.id + 1, url }));
  }, []);

  const showDeepLinkedSpot = useCallback(
    (spot: SpotWithMetrics, eventId: number) => {
      deepLinkSpotRef.current = {
        eventId,
        handled: true,
        loading: false,
        spotId: spot.id,
      };
      showSpot(spot);
    },
    [showSpot],
  );

  useEffect(() => {
    if (!deepLinkEvent.url) return;
    const spotId = spotIdFromDeepLink(deepLinkEvent.url);
    if (!spotId) {
      deepLinkSpotRef.current = null;
      return;
    }
    if (
      deepLinkSpotRef.current?.eventId === deepLinkEvent.id &&
      (deepLinkSpotRef.current.handled || deepLinkSpotRef.current.loading)
    ) {
      return;
    }
    const spot = spotsById.get(spotId);
    if (spot) showDeepLinkedSpot(spot, deepLinkEvent.id);
    else deepLinkSpotRef.current = { eventId: deepLinkEvent.id, handled: demo, loading: !demo, spotId };
    if (demo) {
      if (!spot) setSnack(MAP_COPY[language].spotNotInDemo);
      return;
    }
    // A copy already known may come from the stored list, whose lapsed photo
    // and avatar URLs were dropped, so the server's copy replaces it.
    void api.spots
      .get(spotId, { guest: readOnlyGuest })
      .then((loaded) => {
        const pending = deepLinkSpotRef.current;
        if (!pending || pending.eventId !== deepLinkEvent.id) return;
        const fresh = makeSpotWithMetrics(loaded);
        if (!pending.handled) showDeepLinkedSpot(fresh, deepLinkEvent.id);
        else setSelected((shown) => (shown?.id === fresh.id ? fresh : shown));
      })
      .catch((error: unknown) => {
        const pending = deepLinkSpotRef.current;
        if (!pending || pending.eventId !== deepLinkEvent.id || pending.handled) return;
        deepLinkSpotRef.current = { ...pending, handled: true, loading: false };
        setSnack(MAP_COPY[language][spotFailureCopy(error)]);
        onLinkFailed?.(pending.spotId);
      });
  }, [
    api,
    deepLinkEvent,
    demo,
    language,
    makeSpotWithMetrics,
    onLinkFailed,
    readOnlyGuest,
    setSelected,
    setSnack,
    showDeepLinkedSpot,
    spotsById,
  ]);

  useEffect(() => {
    const pending = deepLinkSpotRef.current;
    if (!pending || pending.handled) return;
    const spot = spotsById.get(pending.spotId);
    if (!spot) return;
    showDeepLinkedSpot(spot, pending.eventId);
  }, [showDeepLinkedSpot, spotsById]);

  return { publishDeepLink };
}
