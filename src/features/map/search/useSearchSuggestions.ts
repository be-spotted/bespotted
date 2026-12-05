import { useMemo } from "react";

import type {
  AppLanguage,
  HubSearchSuggestion,
  HubSummary,
  PlaceSearchSuggestion,
  SearchSuggestion,
  SpotWithMetrics,
} from "../../../app/types";
import type { BespottedApi } from "../../../lib/api/client";
import { MIN_PLACE_SUGGEST_QUERY_LENGTH, SEARCH_SUGGESTION_LIMIT } from "../../../lib/configConstants";
import { rankHubSuggestions } from "./hubSearch";
import { searchScope } from "./searchScope";
import { rankSpotSuggestions } from "./spotSearchRanking";
import { matchTopics, rankTopicSuggestions, topicSuggestions } from "./topicSearch";
import { useTopicCounts, type TopicListScope } from "./useTopicCounts";
import { orderSearchSuggestions } from "./suggestionOrder";
import { useProfileSearch } from "./useProfileSearch";

// No suggestions is one shared list: a new empty array on every camera move
// made the search render again for nothing.
const NO_SUGGESTIONS: SearchSuggestion[] = [];
const nonEmptyOr = <T>(empty: T[], list: T[]) => (list.length ? list : empty);

export type SearchSuggestionsInput = {
  anonymousLabel?: string;
  api: BespottedApi;
  currentUserId: string;
  demo: boolean;
  // Web only: the place hubs a search can find, and the slots map places keep.
  hubCandidates?: HubSearchSuggestion[];
  language: AppLanguage;
  placeSuggestions: PlaceSearchSuggestion[];
  placeSuggestionsQuery: string;
  readOnlyGuest: boolean;
  // Web only: the server's tags around, found even when no loaded post has them.
  remoteHubs?: HubSummary[];
  // Web only: what a tag's list is asked with, so a tag row counts that list.
  // Without it (the app) the row counts the loaded posts.
  topicListScope?: TopicListScope | null;
  // Web only: a guest searches people through the public route.
  guestPeopleSearch?: boolean;
  reservedPlaceSlots?: number;
  searchFullscreenOpen: boolean;
  searchSuggestionsLoading: boolean;
  searching: boolean;
  spotsWithMetrics: SpotWithMetrics[];
  trimmedSearchQuery: string;
  visiblePlaces?: (places: PlaceSearchSuggestion[]) => PlaceSearchSuggestion[];
};

export function useSearchSuggestions({
  anonymousLabel,
  api,
  currentUserId,
  demo,
  hubCandidates,
  language,
  placeSuggestions,
  placeSuggestionsQuery,
  readOnlyGuest,
  remoteHubs,
  topicListScope = null,
  guestPeopleSearch = false,
  reservedPlaceSlots = 0,
  searchFullscreenOpen,
  searchSuggestionsLoading,
  searching,
  spotsWithMetrics,
  trimmedSearchQuery,
  visiblePlaces,
}: SearchSuggestionsInput) {
  const { peopleSearchUnavailable, profileSearchLoading, profileSearchPending, profileSearchSuggestions } =
    useProfileSearch({
      api,
      currentUserId,
      demo,
      readOnlyGuest,
      query: trimmedSearchQuery,
      guestSearch: guestPeopleSearch,
    });
  const scope = searchScope(trimmedSearchQuery);
  const spotSuggestions = useMemo(
    () => rankSpotSuggestions(spotsWithMetrics, scope.generalQuery, Date.now(), anonymousLabel, language),
    [anonymousLabel, language, spotsWithMetrics, scope.generalQuery],
  );
  const placeResults = useMemo(() => {
    if (scope.peopleOnly || placeSuggestionsQuery !== trimmedSearchQuery) return [];
    return visiblePlaces ? visiblePlaces(placeSuggestions) : placeSuggestions;
  }, [placeSuggestions, placeSuggestionsQuery, scope.peopleOnly, trimmedSearchQuery, visiblePlaces]);
  const hubResults = useMemo(
    () => (hubCandidates ? rankHubSuggestions(hubCandidates, scope.generalQuery) : []),
    [hubCandidates, scope.generalQuery],
  );
  const countScope = demo ? null : topicListScope;
  const matchedTopics = useMemo(
    () => (countScope ? matchTopics(spotsWithMetrics, scope.generalQuery, remoteHubs) : []),
    [countScope, remoteHubs, spotsWithMetrics, scope.generalQuery],
  );
  const topicCounts = useTopicCounts({ api, scope: countScope, topics: matchedTopics });
  const topicResults = useMemo(
    () =>
      countScope
        ? topicSuggestions(matchedTopics, topicCounts.counts, language)
        : rankTopicSuggestions(spotsWithMetrics, scope.generalQuery, language),
    [countScope, language, matchedTopics, spotsWithMetrics, scope.generalQuery, topicCounts.counts],
  );
  const searchSuggestions = useMemo<SearchSuggestion[]>(
    () =>
      nonEmptyOr(NO_SUGGESTIONS, orderSearchSuggestions(
        {
          profiles: profileSearchSuggestions,
          hubs: hubResults,
          topics: topicResults,
          spots: spotSuggestions,
          places: placeResults,
        },
        SEARCH_SUGGESTION_LIMIT,
        reservedPlaceSlots,
      )),
    [hubResults, placeResults, profileSearchSuggestions, reservedPlaceSlots, spotSuggestions, topicResults],
  );
  return {
    peopleSearchUnavailable,
    searchSuggestions,
    searchSuggestionsLoading: searchSuggestionsLoading || profileSearchLoading,
    showSearchEmpty:
      scope.emptyEligible &&
      !searching &&
      !searchSuggestionsLoading &&
      !profileSearchLoading &&
      searchSuggestions.length === 0,
    showSearchSuggestionPanel: searchFullscreenOpen && scope.panelOpen,
    // The current query still waits for places, people or tag counts, so the list above
    // belongs to an earlier query.
    searchSuggestionsPending:
      profileSearchPending ||
      topicCounts.pending ||
      (!scope.peopleOnly &&
        scope.generalQuery.length >= MIN_PLACE_SUGGEST_QUERY_LENGTH &&
        placeSuggestionsQuery !== trimmedSearchQuery),
  };
}
