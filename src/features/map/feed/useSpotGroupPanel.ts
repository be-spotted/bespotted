import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { FeedSheetLevel, SpotWithMetrics } from "../../../app/types";
import { groupOpening } from "../navigation/phoneState";
import { sortSpotGroup, type SpotGroup, type SpotGroupSort } from "../spotGroups";

// The panel keeps ids, not the spots, so a post that changes or goes away
// while the panel is open shows its current state.
export type OpenSpotGroup = Omit<SpotGroup, "spots"> & { spotIds: string[] };

export type SpotGroupPanelInput = {
  activeFeedArea: unknown;
  activeHubId: string;
  closeSpotDetail: () => void;
  feedFollowingOnly: boolean;
  feedSheetLevel: FeedSheetLevel;
  // The map's posts, not the feed list's: a group can hold posts the map
  // kept that the feed list no longer shows.
  mapSpotsById: ReadonlyMap<string, SpotWithMetrics>;
  selected: unknown;
  showFeedLevel: (level: FeedSheetLevel) => void;
  wide: boolean;
};

// A hub or cluster opened from the map lists its posts in the feed panel, where
// a long list can be read and sorted. Shared by the web and the app.
export function useSpotGroupPanel(c: SpotGroupPanelInput) {
  const [spotGroup, setSpotGroup] = useState<OpenSpotGroup | null>(null);
  const [spotGroupSort, setSpotGroupSort] = useState<SpotGroupSort>("upcoming");
  const sheet = useRef(c);
  sheet.current = c;
  // How the group was opened (groupOpening). The card row brings back the map
  // state it zoomed in from, camera and card (useFeedRowMemory).
  const raisedList = useRef(false);
  const groupOpen = useRef(false);

  const openSpotGroup = useCallback((group: SpotGroup) => {
    const { spots, ...place } = group;
    setSpotGroup({ ...place, spotIds: spots.map((spot) => spot.id) });
    setSpotGroupSort("upcoming");
    const { closeSpotDetail, feedSheetLevel, selected, showFeedLevel, wide } = sheet.current;
    // An open post covers the feed panel, so it gives way to the list.
    if (selected) closeSpotDetail();
    // Another group over this one keeps the map state the first one left.
    if (groupOpen.current) return;
    groupOpen.current = true;
    raisedList.current = groupOpening({ wide, feedSheetLevel }).raisesList;
    if (raisedList.current) showFeedLevel("full");
  }, []);
  const closeSpotGroup = useCallback(() => {
    setSpotGroup(null);
    const { showFeedLevel, wide } = sheet.current;
    if (raisedList.current && !wide) showFeedLevel("peek");
    raisedList.current = false;
    groupOpen.current = false;
  }, []);

  // Another feed was picked, so the list under the panel is no longer this one.
  const { activeFeedArea, activeHubId, feedFollowingOnly } = c;
  useEffect(() => {
    setSpotGroup(null);
    groupOpen.current = false;
    raisedList.current = false;
  }, [activeFeedArea, activeHubId, feedFollowingOnly]);

  const { mapSpotsById } = c;
  const spotGroupSpots = useMemo(() => {
    if (!spotGroup) return [];
    const spots = spotGroup.spotIds
      .map((id) => mapSpotsById.get(id))
      .filter((spot): spot is SpotWithMetrics => !!spot);
    return sortSpotGroup(spots, spotGroupSort, Date.now());
  }, [mapSpotsById, spotGroup, spotGroupSort]);

  return {
    closeSpotGroup,
    openSpotGroup,
    setSpotGroupSort,
    spotGroup,
    spotGroupSort,
    spotGroupSpots,
  };
}
