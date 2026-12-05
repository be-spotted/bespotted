import { useCallback, useEffect, useRef, useState } from "react";

import type { SearchSuggestion } from "../../../app/types";
import { searchListOf, type SearchList } from "./searchReturn";

export type SearchListReturnInput = {
  activeHubId: string;
  closeSpotGroup: () => void;
  closeTopicHub: () => void;
  searchQuery: string;
  selectSearchSuggestion: (suggestion: SearchSuggestion) => void;
  setSearchExpanded: (expanded: boolean) => void;
  setSearchFocused: (focused: boolean) => void;
  setSearchQuery: (query: string) => void;
  spotGroup: { id: string } | null;
};

// webapp useSearchReturn: Back from a tag's list or a place's panel picked in
// search shows the search again with the query that found it.
export function useSearchListReturn(c: SearchListReturnInput) {
  // The screen puts the functions made here over its own under the same names,
  // so its context is never kept: a pick would call itself without end.
  const { searchQuery, selectSearchSuggestion: select, closeTopicHub: closeTopic, closeSpotGroup: closeGroup } = c;
  const { setSearchQuery, setSearchExpanded, setSearchFocused } = c;
  const now = { searchQuery, select, closeTopic, closeGroup, setSearchQuery, setSearchExpanded, setSearchFocused };
  const latest = useRef(now);
  latest.current = now;
  const [list, setList] = useState<(SearchList & { query: string }) | null>(null);
  const leaving = useRef(false);

  const selectSearchSuggestion = useCallback((suggestion: SearchSuggestion) => {
    const picked = searchListOf(suggestion);
    setList(picked && { ...picked, query: latest.current.searchQuery });
    latest.current.select(suggestion);
  }, []);
  const closeTopicHub = useCallback(() => {
    leaving.current = true;
    latest.current.closeTopic();
  }, []);
  const closeSpotGroup = useCallback(() => {
    leaving.current = true;
    latest.current.closeGroup();
  }, []);

  const shown = !!list && (list.kind === "topic" ? c.activeHubId === list.id : c.spotGroup?.id === list.id);

  useEffect(() => {
    const back = leaving.current;
    leaving.current = false;
    if (!list || shown) return;
    setList(null);
    if (!back) return;
    latest.current.setSearchQuery(list.query);
    latest.current.setSearchExpanded(true);
    latest.current.setSearchFocused(true);
  });

  return { closeSpotGroup, closeTopicHub, selectSearchSuggestion };
}
