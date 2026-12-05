import { useCallback, useRef, useState, type RefObject } from "react";

import type { AppLanguage, Spot } from "../../../app/types";
import type { FeedListOptions, FeedMapSpots, KeptListTag } from "./feedLoad";
import type { BespottedApi } from "../../../lib/api/client";
import type { CachedFeedList } from "../../spots/storage";
import { feedMore } from "./feedListReadiness";
import { mapView } from "../view/mapViewStore";
import { useStartDecision } from "../view/useStartCamera";
import { useFeedLoader } from "./useFeedLoader";
import { useLiveSpots } from "./useLiveSpots";
import { useMapFeedArea } from "./useMapFeedArea";

export type SpotFeedInput = {
  activeHubId: string;
  api: BespottedApi;
  applySpotList: (items: Spot[], options?: FeedListOptions) => Spot[];
  currentUserId: string;
  demo: boolean;
  feedFollowingOnly: boolean;
  feedPosition: [number, number] | null;
  hideOfficialPosts: boolean;
  keptListRef: RefObject<KeptListTag>;
  language: AppLanguage;
  locationReady: boolean;
  // The map's own posts: kept while the map moves, and the points of every
  // post in the view beside the feed's first page.
  mapSpots: FeedMapSpots;
  readOnlyGuest: boolean;
  readSpotCache: () => Promise<CachedFeedList>;
  setSnack: (message: string) => void;
  spotsRef: RefObject<Spot[]>;
  syncFeedAnchor: () => boolean;
};

// The shared feed core around the device position, or the visible part of
// the map once the person moved it (useMapFeedArea), with the map's own posts
// and points beside it, as on the web.
export function useSpotFeed({ activeHubId, api, applySpotList, currentUserId, demo, feedFollowingOnly, feedPosition, hideOfficialPosts, keptListRef, language, locationReady, mapSpots, readOnlyGuest, readSpotCache, setSnack, spotsRef, syncFeedAnchor }: SpotFeedInput) {
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const paginationCursorRef = useRef<string | null>(null);
  const start = useStartDecision({ api, demo, readOnlyGuest });
  const area = useMapFeedArea({ activeHubId, feedFollowingOnly, startArea: start?.feedArea });
  // A list of a map area does not depend on the position: it loads, and the
  // list kept on the device shows, without waiting for the first fix.
  const placeList = !!area.feedArea && !feedFollowingOnly;
  const { activeFeedArea, feedListArea, feedListReady, feedLoadFailed, feedOffline, feedRefreshing, feedStale, loadSpots, mapPostsReady, startSwitch } = useFeedLoader({
    activeHubId,
    api,
    applySpotList,
    currentUserId,
    demo,
    enabled: area.startApplied && (placeList || locationReady),
    feedArea: area.feedArea,
    feedFollowingOnly,
    getVisibleArea: mapView.getVisibleArea,
    hideOfficialPosts,
    keptListRef,
    language,
    mapSpots,
    paginationCursorRef,
    position: placeList ? null : feedPosition,
    readOnlyGuest,
    readSpotCache,
    setFeedArea: area.setFeedArea,
    setHasMoreSpots: feedMore.set,
    setLoading,
    setLoadingMore,
    setSnack,
    spotsRef,
  });

  // A tap on a feed name lists the new feed around the position (the map
  // area is dropped), and its load starts with the switch itself.
  const { clearFeedArea, startApplied } = area;
  const startFeedSwitch = useCallback(
    (hubId: string, followingOnly: boolean) => {
      clearFeedArea();
      startSwitch({ activeHubId: hubId, feedFollowingOnly: followingOnly, feedArea: null, position: feedPosition, enabled: startApplied && locationReady });
    },
    [clearFeedArea, feedPosition, locationReady, startApplied, startSwitch],
  );

  const refreshFeed = useCallback(() => {
    if (!syncFeedAnchor()) void loadSpots(false, true);
  }, [loadSpots, syncFeedAnchor]);

  useLiveSpots({ activeFeedArea, demo, feedFollowingOnly, feedPosition, loadSpots, spotsRef });

  return {
    activeFeedArea,
    feedArea: area.feedArea,
    clearFeedArea: area.clearFeedArea,
    feedListArea,
    feedListReady,
    feedLoadFailed,
    feedOffline,
    feedPreviewArea: area.feedPreviewArea,
    // An older list shows because the last refresh failed (MapStaleNote).
    feedStale,
    // A load runs while a list stays on screen (FeedProgress).
    feedRefreshing,
    loadSpots,
    loading,
    loadingMore,
    mapPostsReady,
    refreshFeed,
    startFeedSwitch,
  };
}
