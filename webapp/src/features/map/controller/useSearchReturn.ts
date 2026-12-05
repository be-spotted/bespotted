import { useCallback, useEffect, useRef, useState } from "react";

import type { SearchSuggestion } from "@shared/app/types";
import { searchListOf, type SearchList } from "@shared/features/map/search/searchReturn";

import { reopenSearch, type SearchReopenCtx } from "./reopenSearch";

type ListReturn = SearchList & { query: string };

type SearchReturnInput = SearchReopenCtx & {
  activeHubId: string;
  closeTopicHub: () => void;
  navigateBack: (close: () => void) => void;
  rememberSearchPick: (query: string) => void;
  searchQuery: string;
  selectSearchSuggestion: (suggestion: SearchSuggestion) => void;
  spotGroup: { id: string } | null;
};

// Back from a search result shows the search again. A person or a post opens
// a panel, which the back stack returns from. A topic or a place's posts open
// a list in the feed instead, so this returns from those: a back action or
// the topic's own close brings the search back. A place only moves the map,
// so there is nothing to return from.
export function useSearchReturn(c: SearchReturnInput) {
  const latest = useRef(c);
  latest.current = c;
  const [list, setList] = useState<ListReturn | null>(null);
  const leaving = useRef(false);

  const selectSearchSuggestion = useCallback((suggestion: SearchSuggestion) => {
    const query = latest.current.searchQuery;
    if (suggestion.kind === "profile" || suggestion.kind === "spot") latest.current.rememberSearchPick(query);
    const picked = searchListOf(suggestion);
    setList(picked && { ...picked, query });
    latest.current.selectSearchSuggestion(suggestion);
  }, []);

  const navigateBack = useCallback((close: () => void) => {
    leaving.current = true;
    latest.current.navigateBack(close);
  }, []);

  const closeTopicHub = useCallback(() => {
    leaving.current = true;
    latest.current.closeTopicHub();
  }, []);

  const shown =
    !!list && (list.kind === "topic" ? c.activeHubId === list.id : c.spotGroup?.id === list.id);

  useEffect(() => {
    const back = leaving.current;
    leaving.current = false;
    if (!list || shown) return;
    setList(null);
    if (back) reopenSearch(latest.current, list.query);
  });

  return {
    closeTopicHub,
    navigateBack,
    searchListReturn: shown ? list.kind : null,
    selectSearchSuggestion,
  };
}
