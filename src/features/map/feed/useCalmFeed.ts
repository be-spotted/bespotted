import { useCallback, useMemo, useRef } from "react";

import type { SpotWithMetrics } from "../../../app/types";
import type { FeedArea } from "./feedArea";
import { selectDisplayedSpots } from "./feedHubs";
import { calmFeedList, type ShownFeed } from "./feedListOrder";
import { isMapPoint, MAP_SPOT_CAP } from "./mapSpotStore";
import { haversineKm } from "./spotMetrics";

export type CalmFeedInput = {
  activeFeedArea: FeedArea | null;
  activeHubId: string;
  currentUserId: string;
  displayedSpots: SpotWithMetrics[];
  feedFollowingOnly: boolean;
  // The area whose list is on screen; another active area is still loading.
  feedListArea: FeedArea | null;
  feedPreviewArea: FeedArea | null;
  mapSpotsWithMetrics: SpotWithMetrics[];
  preferences: { hideOfficialPosts: boolean };
  readOnlyGuest: boolean;
};

// A post the map knows only by its point has no text; only full posts can be rows.
const hasFullCard = (spot: SpotWithMetrics) => !isMapPoint(spot);

// A map at its cap holds a dense area whose own list follows right away: a
// preview there only built the cards twice per pan, so the cards wait for it.
const previewOf = (spots: SpotWithMetrics[]) => (spots.length < MAP_SPOT_CAP ? spots.filter(hasFullCard) : []);

// The feed as the list and the card row show it: a calm change of what was
// on screen. While the map settles on a new area, the posts the map already
// holds there show at once (not at the map's cap), and the server's list then
// completes them.
export function useCalmFeed(c: CalmFeedInput) {
  const { activeFeedArea, activeHubId, displayedSpots, feedListArea, feedPreviewArea, mapSpotsWithMetrics } = c;
  const viewer = c.readOnlyGuest ? "guest" : c.currentUserId;
  const key = [viewer, activeHubId, c.feedFollowingOnly, c.preferences.hideOfficialPosts].join(":");
  const pendingArea = feedPreviewArea ?? (activeFeedArea !== feedListArea ? activeFeedArea : null);
  const leavingArea = !feedPreviewArea && !activeFeedArea && !!feedListArea;
  const shown = useRef<ShownFeed<SpotWithMetrics> | null>(null);
  const order = useCallback(
    (list: SpotWithMetrics[], area: FeedArea) =>
      selectDisplayedSpots({
        activeHubId,
        followingOnlyIds: null,
        nearbySpots: [...list].sort((a, b) => haversineKm(a, area.center) - haversineKm(b, area.center)),
        now: Date.now(),
      }),
    [activeHubId],
  );
  const calm = useMemo(() => {
    const list = calmFeedList({
      previous: shown.current,
      key,
      target: displayedSpots,
      pendingArea,
      leavingArea,
      known: pendingArea ? previewOf(mapSpotsWithMetrics) : [],
      areaMode: !!activeFeedArea,
      order,
    });
    return list as SpotWithMetrics[];
  }, [activeFeedArea, displayedSpots, key, leavingArea, mapSpotsWithMetrics, order, pendingArea]);
  shown.current = { key, area: !!activeFeedArea || !!pendingArea, list: calm };
  return { displayedSpots: calm };
}
