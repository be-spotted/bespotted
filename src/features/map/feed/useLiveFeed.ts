import { useEffect, useRef, type RefObject } from "react";

import type { Spot } from "../../../app/types";
import { INITIAL_CENTER, SPOT_PAGE_SIZE } from "../../../lib/configConstants";
import type { FeedArea } from "./feedArea";
import type { LoadSpots } from "./feedLoad";
import { liveChangeMatters, type LiveFeedView } from "./liveSpotRelevance";
import type { LiveStreamHandlers } from "./liveSpotStream";
import { createLiveSpotsSync, type LiveSpotsSync } from "./liveSpotsSync";

export type LiveFeedInput = {
  activeFeedArea: FeedArea | null;
  demo: boolean;
  feedFollowingOnly: boolean;
  loadSpots: LoadSpots;
  // The position the feed loads around when no area is chosen.
  position: [number, number] | null;
  spotsRef: RefObject<Spot[]>;
};

// How a client reaches the stream and knows whether the map is in sight.
// Read once per mount, so keep it a module constant.
export type LiveFeedPlatform = {
  url: string;
  // null: the client has no stream.
  openStream: ((url: string, handlers: LiveStreamHandlers) => () => void) | null;
  // Starts the sync and follows the app out of sight and back; returns the unsubscribe.
  watch: (sync: LiveSpotsSync) => () => void;
  held?: () => boolean;
};

// New, edited and removed posts reach an open map without a manual refresh.
// The stream only says that something changed near a place; the list is then
// reloaded through the normal route, which applies every visibility rule.
export function useLiveFeed(input: LiveFeedInput, platform: LiveFeedPlatform) {
  // Following is not a list of a place; every other hub is
  // loaded around the anchor with the server's radius.
  const view: LiveFeedView = input.feedFollowingOnly
    ? { anchor: null, radiusKm: null }
    : { anchor: input.activeFeedArea?.center ?? input.position ?? INITIAL_CENTER, radiusKm: input.activeFeedArea?.radiusKm ?? null };
  const latest = useRef({ view, loadSpots: input.loadSpots, spotsRef: input.spotsRef, platform });
  latest.current = { view, loadSpots: input.loadSpots, spotsRef: input.spotsRef, platform };

  useEffect(() => {
    const { openStream, url, watch, held } = latest.current.platform;
    if (input.demo || !openStream) return;
    const sync = createLiveSpotsSync({
      openStream: (handlers) => openStream(url, handlers),
      reload: () => latest.current.loadSpots(false, false, true),
      matters: (places) => liveChangeMatters(places, latest.current.view),
      paged: () => latest.current.spotsRef.current.length > SPOT_PAGE_SIZE,
      held,
    });
    const unwatch = watch(sync);
    return () => {
      unwatch();
      sync.stop();
    };
  }, [input.demo]);
}
