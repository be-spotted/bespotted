import { useMemo } from "react";

import type { FeedArea } from "../feed/feedArea";
import { COPY } from "../../../i18n/copy";
import { withExtras } from "../screen/withExtras";
import { usePlaceHubOverrides } from "../usePlaceHubOverrides";
import { hubSearchCandidates } from "./hubSearch";
import { namedHubsOf, useMapHubGroups } from "./mapHubs";
import { RESERVED_PLACE_SLOTS, uniqueNearbyPlaces } from "./nearbyPlaces";
import { useSearchSuggestions, type SearchSuggestionsInput } from "./useSearchSuggestions";
import type { TopicListScope } from "./useTopicCounts";

type MapSearchInput = Omit<
  SearchSuggestionsInput,
  "anonymousLabel" | "guestPeopleSearch" | "hubCandidates" | "reservedPlaceSlots" | "topicListScope" | "visiblePlaces"
> & {
  // What a tag's list asks with (useSpotFeed): opening a tag ends Following,
  // so it is the feed's area even while Following shows none.
  feedArea: FeedArea | null;
  feedPosition: [number, number] | null;
  hideOfficialPosts: boolean;
};

// The web's search (webapp useSearchController) on the phone: people (guests
// too, through the public route), the hubs on the map and our places, tags counted by the list they
// open (a full first page reads "80+"), posts and map places, one row per
// place, with a few map places always kept.
export function useMapSearchSuggestions(input: MapSearchInput) {
  const { api, currentUserId, feedArea, feedPosition, hideOfficialPosts, language, readOnlyGuest, searchFullscreenOpen } = input;
  const { placeHubOverrides } = usePlaceHubOverrides(api);
  const hubGroups = useMapHubGroups(searchFullscreenOpen);
  const hubCandidates = useMemo(
    () => hubSearchCandidates(namedHubsOf(hubGroups), placeHubOverrides, language),
    [hubGroups, language, placeHubOverrides],
  );
  // A tag opened from search lists the feed's place and filters, without
  // Following (useFeedLoader).
  const topicListScope = useMemo<TopicListScope>(
    () => ({ area: feedArea, currentUserId, hideOfficialPosts, position: feedPosition, readOnlyGuest }),
    [currentUserId, feedArea, feedPosition, hideOfficialPosts, readOnlyGuest],
  );
  return useSearchSuggestions(withExtras<SearchSuggestionsInput>(input, {
    topicListScope,
    anonymousLabel: COPY[language].anonymousAuthor,
    guestPeopleSearch: true,
    hubCandidates,
    reservedPlaceSlots: RESERVED_PLACE_SLOTS,
    visiblePlaces: uniqueNearbyPlaces,
  }));
}
