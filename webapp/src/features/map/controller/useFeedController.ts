import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect } from "react";

import type { PlaceSearchSuggestion } from "@shared/app/types";
import { trackedPreferenceActions } from "@shared/features/map/settings/useMapPreferences";
import { useFeedAreaFollow } from "@shared/features/map/feed/useFeedAreaFollow";
import { useFeedLoader } from "@shared/features/map/feed/useFeedLoader";
import { Keyboard } from "../../../../shims/react-native";

import { DEMO_FOLLOWS_STORE, DISCOVERY_RADIUS_KM } from "../../../lib/config";
import type { CoreCtx } from "./useCoreController";
import type { useLocationController } from "./useLocationController";
import { readGuestHubs, writeGuestHubs } from "../guestHubsCache";

// The web side of the shared feed (useFeedLoader, useFeedAreaFollow): hubs,
// settings persistence and place-suggestion camera moves.
export function useFeedController(c: CoreCtx) {
  const {
    api,
    demo,
    readOnlyGuest,
    sharedPosition,
    remoteHubsRef,
    setRemoteHubs,
    setHubsLoading,
    track,
    setSnack,
    language,
  } = c;
  const { hideOfficialPosts } = c.preferences;
  const { activeHubId, feedArea, feedFollowingOnly, feedFollowsNextMoveRef, ingestMapPoints, ingestMapSpots, keepMapSpotsFor, mapRef, setFeedArea } = c;
  const getVisibleArea = useCallback(() => mapRef.current?.getVisibleArea() ?? null, [mapRef]);
  const feed = useFeedLoader({
    activeHubId,
    api,
    applySpotList: c.applySpotList,
    currentUserId: c.currentUserId,
    demo,
    enabled: true,
    feedArea,
    feedFollowingOnly,
    getVisibleArea,
    hideOfficialPosts,
    keptListRef: c.keptListRef,
    language,
    mapSpots: { keepMapSpotsFor, ingestMapSpots, ingestMapPoints },
    paginationCursorRef: c.paginationCursorRef,
    position: sharedPosition,
    readOnlyGuest,
    readSpotCache: c.readSpotCache,
    setFeedArea,
    setHasMoreSpots: c.setHasMoreSpots,
    setLoading: c.setLoading,
    setLoadingMore: c.setLoadingMore,
    setSnack,
    spotsRef: c.spotsRef,
  });

  const loadHubs = useCallback(async () => {
    if (demo) {
      if (remoteHubsRef.current.length) setRemoteHubs([]);
      return;
    }
    const cacheable = readOnlyGuest && !sharedPosition;
    if (cacheable && !remoteHubsRef.current.length) {
      remoteHubsRef.current = readGuestHubs();
      if (remoteHubsRef.current.length) setRemoteHubs(remoteHubsRef.current);
    }
    if (!remoteHubsRef.current.length) setHubsLoading(true);
    try {
      const hubs = await api.spots.hubs(
        {
          ...(sharedPosition
            ? { lat: sharedPosition[1], lng: sharedPosition[0], radiusKm: DISCOVERY_RADIUS_KM }
            : {}),
          limit: 14,
        },
        { guest: readOnlyGuest },
      );
      setRemoteHubs(hubs);
      remoteHubsRef.current = hubs;
      if (cacheable) writeGuestHubs(hubs);
    } catch {
      if (!remoteHubsRef.current.length) setRemoteHubs([]);
    } finally {
      setHubsLoading(false);
    }
  }, [api, demo, readOnlyGuest, remoteHubsRef, setHubsLoading, setRemoteHubs, sharedPosition]);

  useEffect(() => {
    void loadHubs();
  }, [loadHubs]);

  const { setFollowingIds } = c;
  useEffect(() => {
    if (!demo) {
      setFollowingIds(new Set());
      return;
    }
    AsyncStorage.getItem(DEMO_FOLLOWS_STORE)
      .then((value) => {
        if (!value) return;
        const ids = JSON.parse(value) as string[];
        setFollowingIds(new Set(ids.filter(Boolean)));
      })
      .catch(() => {});
  }, [demo, setFollowingIds]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const preferenceActions = trackedPreferenceActions(c.preferences, track);

  const { setCenter, setSearchedPlace, placing, setDraftCoordinate } = c;
  const {
    setSearchFocused,
    setSearchExpanded,
    setSearchQuery,
    setDraftPlaceName,
  } = c;
  const applyPlaceSuggestion = useCallback(
    (suggestion: PlaceSearchSuggestion, source: "suggestion" | "submit") => {
      Keyboard.dismiss();
      setSearchFocused(false);
      setSearchExpanded(false);
      setSearchQuery(suggestion.title);
      setSearchedPlace(suggestion.coordinate);
      setCenter(suggestion.coordinate);
      if (!placing) feedFollowsNextMoveRef.current = true;
      if (placing) {
        setDraftCoordinate(suggestion.coordinate);
        setDraftPlaceName(suggestion.title);
      }
      mapRef.current?.flyTo({ center: suggestion.coordinate, zoom: 15, duration: 650 });
      track("map_search_resolved", { source });
    },
    [feedFollowsNextMoveRef, mapRef, placing, setCenter, setDraftCoordinate, setDraftPlaceName, setSearchExpanded, setSearchFocused, setSearchQuery, setSearchedPlace, track],
  );

  const { composer } = c;
  const follow = useFeedAreaFollow({
    activeHubId,
    composer,
    feedArea,
    feedAreaAvailable: feed.feedAreaAvailable,
    feedFollowingOnly,
    getVisibleArea,
    placing,
    setFeedArea,
  });

  const clearFeedArea = useCallback(() => {
    setFeedArea(null);
    if (sharedPosition) mapRef.current?.flyTo({ center: sharedPosition });
  }, [mapRef, setFeedArea, sharedPosition]);

  return {
    activeFeedArea: feed.activeFeedArea,
    applyPlaceSuggestion,
    clearFeedArea,
    feedAreaAvailable: feed.feedAreaAvailable,
    feedListArea: feed.feedListArea,
    feedLoadFailed: feed.feedLoadFailed,
    feedStale: feed.feedStale,
    mapPostsReady: feed.mapPostsReady,
    feedPreviewArea: follow.feedPreviewArea,
    feedRefreshing: feed.feedRefreshing,
    loadHubs,
    loadSpots: feed.loadSpots,
    previewFeedArea: follow.previewFeedArea,
    showFeedArea: follow.showFeedArea,
    ...preferenceActions,
  };
}

export type FeedCtx = CoreCtx &
  ReturnType<typeof useFeedController> &
  ReturnType<typeof useLocationController>;
