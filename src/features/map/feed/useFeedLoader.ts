import { useCallback, useEffect, useRef, useState } from "react";

import type { FeedArea } from "./feedArea";
import { createFeedLoads, type FeedLoadInput, type FeedMapSpots, type LoadSpots, type MapLoad } from "./feedLoad";
import { feedQueryKey } from "./feedQueryKey";

export type FeedLoaderInput = Omit<FeedLoadInput, "activeFeedArea" | "mapSpots"> & {
  // false holds the loads, for example until the device position is known.
  enabled: boolean;
  feedArea: FeedArea | null;
  // null: the map shows the feed's own posts only, and no map points are asked for.
  mapSpots: FeedMapSpots | null;
};

// What a switch changes before its render: the feed, and the place it lists.
export type FeedSwitch = Pick<FeedLoaderInput, "activeHubId" | "feedFollowingOnly" | "feedArea" | "position" | "enabled">;

const FEED_POSTS_ONLY: FeedMapSpots = {
  keepMapSpotsFor: () => undefined,
  ingestMapSpots: () => undefined,
  ingestMapPoints: () => undefined,
};

// The feed list of the map screen, shared by the web and the app: it loads
// the list for the map area (or the position), pages it, reuses a list that
// already holds a smaller area, and tops up the map's posts.
export function useFeedLoader(input: FeedLoaderInput) {
  const [feedLoads] = useState(createFeedLoads);
  const [feedLoadFailed, setFeedLoadFailed] = useState(false);
  const [feedStale, setFeedStale] = useState(false);
  const [feedOffline, setFeedOffline] = useState(false);
  const [feedRefreshing, setFeedRefreshing] = useState(false);
  const [feedListArea, setFeedListArea] = useState<FeedArea | null>(null);
  const [feedListKey, setFeedListKey] = useState<string | null>(null);
  // The map lays out a view once: its posts count as ready only when the load
  // for the current place and feed has its points too, never an earlier one.
  const [mapLoad, setMapLoad] = useState<MapLoad | null>(null);
  const { activeHubId, api, applySpotList, currentUserId, demo, enabled, feedFollowingOnly, getVisibleArea, hideOfficialPosts, language, position, readOnlyGuest, setFeedArea } = input;
  const { keepMapSpotsFor, ingestMapSpots, ingestMapPoints } = input.mapSpots ?? FEED_POSTS_ONLY;

  // Following is not a list of a place, so the area skips it.
  const feedAreaAvailable = !feedFollowingOnly;
  const activeFeedArea = feedAreaAvailable ? input.feedArea : null;
  const queryKey = feedQueryKey({ activeHubId, area: activeFeedArea, currentUserId, feedFollowingOnly, hideOfficialPosts, position, readOnlyGuest });
  const feedListReady = feedListKey === queryKey;
  const mapPostsReady = !!mapLoad?.ready && mapLoad.key === queryKey;

  // A load keeps the values of the render it was made in; only a change to
  // what the list is asked for makes a new one (and so a new load below).
  const snapshot: FeedLoadInput = { ...input, activeFeedArea, mapSpots: { keepMapSpotsFor, ingestMapSpots, ingestMapPoints } };
  const view = { setFeedListArea, setFeedListKey, setFeedLoadFailed, setFeedOffline, setFeedRefreshing, setFeedStale, setMapLoad };
  const loadSpots = useCallback<LoadSpots>(
    (append, showLoading, quiet) => feedLoads(snapshot, view)(append, showLoading, quiet),
    [activeFeedArea, activeHubId, applySpotList, api, currentUserId, demo, feedFollowingOnly, getVisibleArea, hideOfficialPosts, ingestMapPoints, ingestMapSpots, keepMapSpotsFor, language, position, readOnlyGuest, setFeedArea],
  );

  // A switch may start its own load in the handler that makes it
  // (startSwitch), so the list state changes in the switch's render and not
  // in one of its own after it. The render it was made for then starts none.
  const latest = useRef(input);
  latest.current = input;
  const startedKey = useRef<string | null>(null);
  const startSwitch = useCallback(
    (change: FeedSwitch) => {
      const next = { ...latest.current, ...change };
      if (!next.enabled) return;
      const area = next.feedFollowingOnly ? null : next.feedArea;
      startedKey.current = feedQueryKey({ ...next, area });
      void feedLoads({ ...next, activeFeedArea: area, mapSpots: next.mapSpots ?? FEED_POSTS_ONLY }, view)();
    },
    // `view` holds React's state setters only; the rest is the newest render's.
    [feedLoads],
  );

  useEffect(() => {
    if (enabled && startedKey.current !== queryKey) void loadSpots();
  }, [enabled, loadSpots]);
  // A started load counts for the next render only.
  useEffect(() => {
    startedKey.current = null;
  });

  return { activeFeedArea, feedAreaAvailable, feedListArea, feedListReady, feedLoadFailed, feedOffline, feedRefreshing, feedStale, loadSpots, mapPostsReady, startSwitch };
}
