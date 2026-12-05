import { useCallback, useState } from "react";

import {
  parseRecentSearches,
  RECENT_SEARCHES_STORE,
  withoutRecentSearch,
  withRecentSearch,
} from "@shared/features/map/search/recentSearches";

const read = () => {
  try {
    return parseRecentSearches(window.localStorage.getItem(RECENT_SEARCHES_STORE));
  } catch {
    return [];
  }
};

const write = (list: string[]) => {
  try {
    if (list.length) window.localStorage.setItem(RECENT_SEARCHES_STORE, JSON.stringify(list));
    else window.localStorage.removeItem(RECENT_SEARCHES_STORE);
  } catch {
    // A private window without storage keeps the list for this visit only.
  }
};

// The search pill's own list of recent searches: local state, so remembering
// one never renders the map screen.
export function useRecentSearches() {
  const [recent, setRecent] = useState<string[]>(read);
  const update = useCallback((next: (list: string[]) => string[]) => {
    setRecent((list) => {
      const value = next(list);
      write(value);
      return value;
    });
  }, []);
  const remember = useCallback((query: string) => update((list) => withRecentSearch(list, query)), [update]);
  const forget = useCallback((query: string) => update((list) => withoutRecentSearch(list, query)), [update]);
  const clear = useCallback(() => update(() => []), [update]);
  return { recent, remember, forget, clear };
}
