import { useMemo } from "react";

import { hubSearchCandidates } from "@shared/features/map/search/hubSearch";
import { RESERVED_PLACE_SLOTS, uniqueNearbyPlaces } from "@shared/features/map/search/nearbyPlaces";
import { useSearchSuggestions } from "@shared/features/map/search/useSearchSuggestions";
import { usePlaceSearch } from "@shared/features/map/search/usePlaceSearch";
import type { TopicListScope } from "@shared/features/map/search/useTopicCounts";
import { COPY } from "@shared/i18n/copy";

import type { NotificationsCtx } from "./useNotificationsController";
import { usePlaceHubOverrides } from "@shared/features/map/usePlaceHubOverrides";

export function useSearchController(c: NotificationsCtx) {
  const placeSearch = usePlaceSearch({ ...c, searchBias: c.sharedPosition });
  // Wide web keeps the map and search pill usable beside an open panel, so
  // results show there too. On phones a panel covers the whole screen.
  const overrides = usePlaceHubOverrides(c.api).placeHubOverrides;
  const { currentUserId, feedArea, language, mapPlaceHubs, readOnlyGuest, sharedPosition } = c;
  const { hideOfficialPosts } = c.preferences;
  const hubCandidates = useMemo(
    () => hubSearchCandidates(mapPlaceHubs.hubs, overrides, language),
    [language, mapPlaceHubs.hubs, overrides],
  );
  // A tag opened from search lists the feed's place and filters, without
  // Following (useFeedController, useFeedLoader).
  const topicListScope = useMemo<TopicListScope>(
    () => ({ area: feedArea, currentUserId, hideOfficialPosts, position: sharedPosition, readOnlyGuest }),
    [currentUserId, feedArea, hideOfficialPosts, readOnlyGuest, sharedPosition],
  );
  const suggestions = useSearchSuggestions({
    ...c,
    anonymousLabel: COPY[language].anonymousAuthor,
    guestPeopleSearch: true,
    hubCandidates,
    reservedPlaceSlots: RESERVED_PLACE_SLOTS,
    searchFullscreenOpen: c.wide ? c.searchExpanded : c.searchFullscreenOpen,
    topicListScope,
    visiblePlaces: uniqueNearbyPlaces,
  });

  return { ...placeSearch, ...suggestions };
}

export type SearchCtx = NotificationsCtx & ReturnType<typeof useSearchController>;
