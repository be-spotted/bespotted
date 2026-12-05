import type { CameraRef } from "@maplibre/maplibre-react-native";
import { useCallback, useRef, type RefObject } from "react";

import type { FeedSheetLevel, SpotWithMetrics } from "../../../app/types";
import { NEARBY_HUB_ID } from "../../../lib/configConstants";
import { useMotion } from "../../../ui/motion/motion";
import { closePanelKeys, type PanelClosers, type PanelKey } from "../navigation/panelStack";
import { showOnMapPlan } from "../navigation/phoneState";
import { mapCameraApi } from "../view/mapCameraApi";
import { mapView } from "../view/mapViewStore";
import { mapPlaceChoice } from "../feed/mapPlaceChoice";
import { MAP_TOP_BAR_HEIGHT } from "../view/useSpotOverlays";

// Every panel a post can sit over: "Show on map" always ends on the map.
const PANELS_OVER_MAP: PanelKey[] = ["spot", "settings", "notifications", "messages", "saved", "profile", "editor"];

export type ShowSpotOnMapInput = PanelClosers & {
  activeHubId: string;
  camera: RefObject<CameraRef | null>;
  closeSpotDetail: () => void;
  displayedSpots: readonly { id: string }[];
  feedFollowingOnly: boolean;
  feedStops: { peek: number };
  // Brings the post's card into the row (useFeedCardMarks).
  requestFeedCard?: (id: string) => void;
  topUiInset?: number;
  setActiveHubId: (hubId: string) => void;
  setFeedFollowingOnly: (followingOnly: boolean) => void;
  resetBackStack: () => void;
  snapFeedSheet: (level: FeedSheetLevel) => void;
};

// webapp/src/features/map/controller/useShowOnMap.ts on a phone: whatever was
// open closes, as a fresh start that Back does not undo, and the map state
// comes back with the camera on the pin above the cards. A post the current
// list does not hold switches the feed to Okolica, whose list follows the map.
export function useShowSpotOnMap(input: ShowSpotOnMapInput) {
  const { reduced } = useMotion();
  const latest = useRef(input);
  latest.current = input;
  return useCallback(
    (spot: SpotWithMetrics) => {
      const { activeHubId, camera, displayedSpots, feedFollowingOnly, feedStops, requestFeedCard, setActiveHubId, setFeedFollowingOnly, snapFeedSheet, topUiInset } =
        latest.current;
      const plan = showOnMapPlan(displayedSpots, spot.id, { activeHubId, feedFollowingOnly });
      mapPlaceChoice.chose();
      latest.current.resetBackStack();
      closePanelKeys(latest.current, PANELS_OVER_MAP);
      if (plan.switchToNearby) {
        setFeedFollowingOnly(false);
        setActiveHubId(NEARBY_HUB_ID);
      }
      snapFeedSheet("peek");
      if (plan.followMap) mapView.followNextMove();
      requestFeedCard?.(spot.id);
      mapCameraApi(camera).focusSpot(spot, {
        topInset: (topUiInset ?? 0) + MAP_TOP_BAR_HEIGHT,
        bottomInset: feedStops.peek,
        reducedMotion: reduced,
      });
    },
    [reduced],
  );
}
