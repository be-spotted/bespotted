import { useCallback } from "react";

import type { FeedSheetLevel, SpotWithMetrics } from "../../../app/types";
import { useSpotGroupPanel } from "../feed/useSpotGroupPanel";
import type { MapGroup } from "./levelPress";

export type MapGroupOpenInput = {
  activeFeedArea: unknown;
  activeHubId: string;
  closeSpotDetail: () => void;
  feedFollowingOnly: boolean;
  feedSheetLevel: FeedSheetLevel;
  mapSpotsById: ReadonlyMap<string, SpotWithMetrics>;
  selected: unknown;
  snapFeedSheet: (level: FeedSheetLevel) => void;
};

// A named place, or posts on one spot, opened from the map: its own panel
// over the list (the shared useSpotGroupPanel), while the map fits its posts
// (useLevelPress).
export function useMapGroupOpen({ snapFeedSheet, ...input }: MapGroupOpenInput) {
  const panel = useSpotGroupPanel({ ...input, showFeedLevel: snapFeedSheet, wide: false });
  const { openSpotGroup: openGroup } = panel;
  const openSpotGroup = useCallback(
    (group: MapGroup) =>
      openGroup({
        id: group.id,
        name: group.place?.name ?? null,
        place: group.place,
        latitude: group.latitude,
        longitude: group.longitude,
        spots: group.spots,
      }),
    [openGroup],
  );
  return { ...panel, openSpotGroup };
}
