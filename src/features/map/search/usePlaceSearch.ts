import { useEffect, useState } from "react";
import { Keyboard } from "react-native";

import type { AppLanguage, PlaceSearchSuggestion } from "../../../app/types";
import {
  MIN_PLACE_SUGGEST_QUERY_LENGTH,
  PLACE_SUGGESTION_LIMIT,
} from "../../../lib/configConstants";
import { fetchPlaceSuggestions } from "../../search/placeSearch";
import { MAP_COPY } from "../mapCopy";
import type { TrackEvent } from "../session/useMapSession";
import { searchScope } from "./searchScope";
import { readMapCenter, type MapCenter } from "../mapCenter";
import { nearbyPlacesFirst } from "./nearbyPlaces";

export type PlaceSearchInput = {
  applyPlaceSuggestion: (
    suggestion: PlaceSearchSuggestion,
    source: "submit",
  ) => unknown;
  center: MapCenter;
  language: AppLanguage;
  placeSuggestions: PlaceSearchSuggestion[];
  placeSuggestionsQuery: string;
  searchBias: [number, number] | null | undefined;
  searchExpanded: boolean;
  searchQuery: string;
  setPlaceSuggestions: (suggestions: PlaceSearchSuggestion[]) => void;
  setPlaceSuggestionsQuery: (query: string) => void;
  setSearchExpanded: (expanded: boolean) => void;
  setSearchFocused: (focused: boolean) => void;
  setSearchQuery: (query: string) => void;
  setSearchSuggestionsLoading: (loading: boolean) => void;
  setSearchedPlace: (place: [number, number] | null) => void;
  setSearching: (searching: boolean) => void;
  setSnack: (message: string) => void;
  track: TrackEvent;
};

export function usePlaceSearch({
  applyPlaceSuggestion,
  center,
  language,
  placeSuggestions,
  placeSuggestionsQuery,
  searchBias,
  searchExpanded,
  searchQuery,
  setPlaceSuggestions,
  setPlaceSuggestionsQuery,
  setSearchExpanded,
  setSearchFocused,
  setSearchQuery,
  setSearchSuggestionsLoading,
  setSearchedPlace,
  setSearching,
  setSnack,
  track,
}: PlaceSearchInput) {
  // The query whose place lookup failed, so the panel says so instead of
  // "nothing found" (device test 2 G02: a 403 read as no results).
  const [failedQuery, setFailedQuery] = useState("");
  useEffect(() => {
    const query = searchScope(searchQuery).generalQuery;
    if (!searchExpanded || query.length < MIN_PLACE_SUGGEST_QUERY_LENGTH) {
      setPlaceSuggestions([]);
      setPlaceSuggestionsQuery("");
      setSearchSuggestionsLoading(false);
      return;
    }
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => {
      setSearchSuggestionsLoading(true);
      void fetchPlaceSuggestions({
        query,
        bias: searchBias ?? readMapCenter(center),
        limit: PLACE_SUGGESTION_LIMIT,
        language,
        signal: controller.signal,
      })
        .then((suggestions) => {
          if (!active) return;
          setFailedQuery("");
          setPlaceSuggestions(nearbyPlacesFirst(suggestions, readMapCenter(center)));
          setPlaceSuggestionsQuery(query);
        })
        .catch((error: { name?: string }) => {
          if (!active || error?.name === "AbortError") return;
          setFailedQuery(query);
          setPlaceSuggestions([]);
          setPlaceSuggestionsQuery(query);
        })
        .finally(() => {
          if (active) setSearchSuggestionsLoading(false);
        });
    }, 420);
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [center, language, searchBias, searchExpanded, searchQuery]);

  const clearSearch = () => {
    Keyboard.dismiss();
    setSearchQuery("");
    setSearchFocused(false);
    setSearchExpanded(false);
    setSearching(false);
    setPlaceSuggestions([]);
    setPlaceSuggestionsQuery("");
    setSearchedPlace(null);
  };

  const searchPlace = async () => {
    const query = searchScope(searchQuery).generalQuery;
    if (!query) return;
    track("map_search_submitted", { query_length: query.length });
    const freshSuggestions =
      placeSuggestionsQuery === query ? placeSuggestions : [];
    if (freshSuggestions[0]) {
      applyPlaceSuggestion(freshSuggestions[0], "submit");
      return;
    }
    setSearching(true);
    try {
      const [first] = nearbyPlacesFirst(
        await fetchPlaceSuggestions({
          query,
          bias: searchBias ?? readMapCenter(center),
          limit: PLACE_SUGGESTION_LIMIT,
          language,
        }),
        readMapCenter(center),
      );
      if (!first) {
        track("map_search_failed", { reason: "no_results" });
        setSnack(MAP_COPY[language].placeNotFound);
        return;
      }
      applyPlaceSuggestion(first, "submit");
    } catch {
      track("map_search_failed", { reason: "exception" });
      setSnack(MAP_COPY[language].placeSearchFailed);
    } finally {
      setSearching(false);
    }
  };

  const generalQuery = searchScope(searchQuery).generalQuery;
  return { clearSearch, placeSearchFailed: !!generalQuery && failedQuery === generalQuery, searchPlace };
}
