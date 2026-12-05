import { useCallback, useEffect, useRef, useState } from "react";

import type { SpotWithMetrics } from "@shared/app/types";
import { PLACE_HUB_MAX_ZOOM } from "@shared/features/map/placeHubs";
import { NEARBY_HUB_ID } from "@shared/lib/configConstants";

import { showOnMapPlan } from "@shared/features/map/navigation/phoneState";
import type { MapCtx } from "./useTrustPanelsWeb";

// The wide map keeps its own street zoom; a phone goes past the hubs and
// groups, like a swiped card, so the pin stands alone.
const WIDE_ZOOM = 16;
const PHONE_ZOOM = Math.max(WIDE_ZOOM, PLACE_HUB_MAX_ZOOM + 0.2);
// Height of the search and account buttons over the top of the phone map.
const TOP_CONTROLS_PX = 64;
// A far post joins the feed once the feed has followed the map there.
const CARD_WAIT_MS = 8000;

export type ShowOnMapCtx = Pick<
  MapCtx,
  | "activeHubId"
  | "choseMapPlace"
  | "clearSearch"
  | "closeSpotDetail"
  | "closeSpotGroup"
  | "displayedSpots"
  | "feedFollowingOnly"
  | "feedFollowsNextMoveRef"
  | "feedSheetLevel"
  | "feedSnapPoints"
  | "mapRef"
  | "requestFeedCard"
  | "resetBackStack"
  | "searchExpanded"
  | "selected"
  | "setActiveHubId"
  | "setFeedFollowingOnly"
  | "showFeedLevel"
  | "spotGroup"
  | "wide"
>;

export type ShowOnMap = { showSpotOnMap: (spot: SpotWithMetrics) => void };

type Pending = { spot: SpotWithMetrics; followMap: boolean; flown: boolean };

// "Show on map" from an open post. On a phone it always ends in the map state
// with that post's card in view and its pin marked, whatever was open; the
// post is closed another way than back, so the way back is forgotten.
export function useShowOnMap(c: ShowOnMapCtx): ShowOnMap {
  const [pending, setPending] = useState<Pending | null>(null);
  const latest = useRef(c);
  latest.current = c;

  const showSpotOnMap = useCallback((spot: SpotWithMetrics) => {
    const { wide, mapRef } = latest.current;
    if (wide) {
      mapRef.current?.flyTo({ center: [spot.longitude, spot.latitude], zoom: WIDE_ZOOM, duration: 500 });
      return;
    }
    const current = latest.current;
    const plan = showOnMapPlan(current.displayedSpots, spot.id, current);
    current.choseMapPlace();
    current.resetBackStack();
    current.closeSpotDetail();
    if (current.searchExpanded) current.clearSearch();
    // Closed here: closing it after the flight would fly the map back to where
    // the group was opened.
    if (current.spotGroup) current.closeSpotGroup();
    if (plan.switchToNearby) {
      current.setFeedFollowingOnly(false);
      current.setActiveHubId(NEARBY_HUB_ID);
    }
    current.showFeedLevel("peek");
    setPending({ spot, followMap: plan.followMap, flown: false });
  }, []);

  // The flight starts once the card row is back: the row brings back the card
  // it remembers and moves the map to it as it mounts, and this post wins.
  useEffect(() => {
    if (!pending || pending.flown) return;
    pending.flown = true;
    const { feedFollowsNextMoveRef, feedSnapPoints, mapRef } = latest.current;
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({
      center: [pending.spot.longitude, pending.spot.latitude],
      zoom: Math.max(map.getZoom(), PHONE_ZOOM),
      duration: 500,
      offset: [0, (TOP_CONTROLS_PX - feedSnapPoints.peek) / 2],
    });
    // Set after the call: a flight it cuts short ends inside it.
    if (pending.followMap) feedFollowsNextMoveRef.current = true;
  }, [pending]);

  const { displayedSpots, feedSheetLevel, requestFeedCard, selected } = c;
  useEffect(() => {
    if (!pending) return;
    if (selected || feedSheetLevel !== "peek") {
      setPending(null);
      return;
    }
    if (!displayedSpots.some((spot) => spot.id === pending.spot.id)) return;
    requestFeedCard(pending.spot.id);
    setPending(null);
  }, [displayedSpots, feedSheetLevel, pending, requestFeedCard, selected]);

  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setPending(null), CARD_WAIT_MS);
    return () => clearTimeout(timer);
  }, [pending]);

  return { showSpotOnMap };
}
