import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { mapView } from "../view/mapViewStore";
import type { FeedArea } from "./feedArea";
import { useFeedAreaFollow } from "./useFeedAreaFollow";

export type MapFeedAreaInput = {
  activeHubId: string;
  feedFollowingOnly: boolean;
  // The area the map starts on (startCameraStore), once decided.
  startArea: FeedArea | null | undefined;
};

// The app's feed follows the visible part of the map a moment after the map
// rests from a move the person made, as on the web; never while a post is
// placed or written. A tap on a feed name or locate drops the area again.
export function useMapFeedArea({ activeHubId, feedFollowingOnly, startArea }: MapFeedAreaInput) {
  const [feedArea, setFeedArea] = useState<FeedArea | null>(null);
  // The first load waits for the start area: one load before it would ask
  // for the list around the position and then be replaced.
  const [startApplied, setStartApplied] = useState(false);
  const held = useSyncExternalStore(mapView.subscribeHeld, mapView.isHeld);
  useEffect(() => {
    if (startArea === undefined) return;
    if (startArea) setFeedArea(startArea);
    setStartApplied(true);
  }, [startArea]);
  const { feedPreviewArea, previewFeedArea, showFeedArea } = useFeedAreaFollow({
    activeHubId,
    composer: false,
    feedArea,
    feedAreaAvailable: !feedFollowingOnly,
    feedFollowingOnly,
    getVisibleArea: mapView.getVisibleArea,
    placing: held,
    setFeedArea,
  });
  useEffect(
    () => mapView.subscribe((event) => (event === "preview" ? previewFeedArea() : showFeedArea())),
    [previewFeedArea, showFeedArea],
  );
  const clearFeedArea = useCallback(() => setFeedArea(null), []);
  useEffect(() => mapView.subscribeNearby(clearFeedArea), [clearFeedArea]);
  return { clearFeedArea, feedArea, feedPreviewArea, setFeedArea, startApplied };
}
