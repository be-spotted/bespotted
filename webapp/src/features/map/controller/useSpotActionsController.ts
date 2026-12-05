import { useCallback, useEffect, useRef, useState } from "react";

import type { SpotWithMetrics } from "@shared/app/types";
import { useSpotReactions } from "@shared/features/map/feed/useSpotReactions";
import {
  isSpotOrClusterFeature,
  nearestSpotInReach,
  spotOpenedMetrics,
} from "@shared/features/map/spotDetail/spotDetailLogic";
import { useSpotDeepLink } from "@shared/features/map/spotDetail/useSpotDeepLink";
import { isLocalOnlySpot } from "@shared/features/spots/storage";

import { spotIdFromDeepLink } from "../../../lib/config";
import type { AccountCtx } from "./useAccountController";
import { dropFailedLink } from "./usePanelHistory";
import { popstateOpensDeepLink } from "@shared/features/map/navigation/panelExclusivity";
import { useStableCallback } from "@shared/lib/useStableCallback";

export type MapFeature = {
  properties?: Record<string, unknown> | null;
  geometry?: { type: string; coordinates?: number[] } | null;
};

export type MapPressEvent = {
  features?: MapFeature[];
  // Spots drawn inside another marker (a place hub): never the nearest pick.
  hiddenSpotIds?: Set<string>;
  lngLat?: [number, number];
  point?: [number, number];
};

// Web side of spot actions: detail opening and map presses, with the
// shared reactions and deep link hooks.
export function useSpotActionsController(c: AccountCtx) {
  const {
    track,
    setSelected,
    mapSpotsWithMetrics,
    mapRef,
    mapSpotsById,
    fullScreenOpen,
    placing,
    setDraftCoordinate,
    setDraftPlaceName,
    distanceFromCoordinateKm,
  } = c;

  const reactions = useSpotReactions(c);
  const [spotOpenRequest, setSpotOpenRequest] = useState(0);

  const { recordSpotOpen } = c;
  const openSpotDetail = useCallback(
    (spot: SpotWithMetrics) => {
      track("spot_opened", {
        local_only: isLocalOnlySpot(spot),
        ...spotOpenedMetrics(spot),
      });
      recordSpotOpen(spot);
      setSelected(spot);
      setSpotOpenRequest((count) => count + 1);
    },
    [recordSpotOpen, setSelected, track],
  );

  // Phone map state: the post card under the map is the preview, so a tap on a
  // pin brings its card, and a tap on the pin of the card in view opens it.
  // A ref, not state: a swipe to the next card must not render the screen.
  const feedCardId = useRef<string | null>(null);
  const setFeedCardId = useCallback((id: string | null) => {
    feedCardId.current = id;
  }, []);
  const [feedCardRequest, setFeedCardRequest] = useState<{ id: string; count: number } | null>(null);
  const cardsShown = !c.wide && c.feedSheetLevel === "peek";
  const { displayedSpots } = c;
  const requestFeedCard = useCallback(
    (id: string) => setFeedCardRequest((previous) => ({ id, count: (previous?.count ?? 0) + 1 })),
    [],
  );
  const { withMapCard } = c;
  const pressSpot = useStableCallback((pressed: SpotWithMetrics) =>
    withMapCard(pressed, (spot) => {
      if (!cardsShown || spot.id === feedCardId.current || !displayedSpots.some((item) => item.id === spot.id)) {
        openSpotDetail(spot);
        return;
      }
      requestFeedCard(spot.id);
    }),
  );

  const showDeepLinkedSpot = useCallback(
    (spot: SpotWithMetrics) => {
      openSpotDetail(spot);
      mapRef.current?.flyTo({ center: [spot.longitude, spot.latitude], duration: 500 });
    },
    [mapRef, openSpotDetail],
  );

  const { publishDeepLink } = useSpotDeepLink({ ...c, onLinkFailed: dropFailedLink, showSpot: showDeepLinkedSpot });

  useEffect(() => {
    let previousHref = window.location.href;
    if (spotIdFromDeepLink(previousHref)) publishDeepLink(previousHref);
    const onPop = (event: PopStateEvent) => {
      const href = window.location.href;
      const opens = popstateOpensDeepLink(previousHref, href, event.state);
      previousHref = href;
      if (opens) publishDeepLink(href);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [publishDeepLink]);

  const handleSpotFeature = useCallback(
    (feature?: MapFeature) => {
      const properties = feature?.properties;
      const groupId = properties?.groupId;
      if (typeof groupId === "string") {
        mapRef.current?.openGroup(groupId);
        return;
      }
      const spotId = properties?.spotId;
      if (typeof spotId !== "string") return;
      const spot = mapSpotsById.get(spotId);
      if (spot) pressSpot(spot);
    },
    [mapRef, mapSpotsById, pressSpot],
  );

  const handleMapPress = useCallback(
    (event: MapPressEvent) => {
      const { lngLat, point } = event;
      // The pin goes where the map was clicked and the map stays put, so on a
      // phone it is not pulled under the composer sheet.
      if (placing) {
        if (lngLat) {
          setDraftCoordinate(lngLat);
          setDraftPlaceName(null);
        }
        return;
      }
      if (fullScreenOpen && !c.wide) return;
      const featureFromEvent = event.features?.[0];
      if (featureFromEvent) {
        handleSpotFeature(featureFromEvent);
        return;
      }
      if (!point) return;
      const spotFeature = mapRef.current
        ?.queryFeaturesNear(point, 48)
        .find(isSpotOrClusterFeature);
      if (spotFeature) {
        handleSpotFeature(spotFeature);
        return;
      }
      if (!lngLat) return;
      const nearest = nearestSpotInReach(
        mapSpotsWithMetrics,
        (spot) => distanceFromCoordinateKm(spot, lngLat),
        event.hiddenSpotIds,
      );
      if (nearest) pressSpot(nearest);
    },
    [c.wide, distanceFromCoordinateKm, fullScreenOpen, handleSpotFeature, mapRef, mapSpotsWithMetrics, placing, pressSpot, setDraftCoordinate, setDraftPlaceName],
  );

  const dismissSpotDetail = useCallback(() => {
    setSelected(null);
  }, [setSelected]);

  return {
    dismissSpotDetail,
    feedCardRequest,
    handleMapPress,
    pressSpot,
    requestFeedCard,
    setFeedCardId,
    openSpotDetail,
    spotOpenRequest,
    ...reactions,
  };
}

export type SpotActionsCtx = AccountCtx & ReturnType<typeof useSpotActionsController>;
