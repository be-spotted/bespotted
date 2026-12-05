import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState } from "react";

import { parseRecentSearches, RECENT_SEARCHES_STORE, withoutRecentSearch, withRecentSearch } from "./recentSearches";

const write = (list: string[]) =>
  void (list.length
    ? AsyncStorage.setItem(RECENT_SEARCHES_STORE, JSON.stringify(list))
    : AsyncStorage.removeItem(RECENT_SEARCHES_STORE)
  ).catch(() => undefined);

// webapp useRecentSearches on the app's storage: the searches run on this
// phone, newest first, kept on the device only and dropped on sign-out
// (forgetAccountCaches). Read as the search opens, while the pill grows.
export function useRecentSearches() {
  const [recent, setRecent] = useState<string[]>([]);
  // A change before the stored list is read must not be lost under it.
  const touched = useRef(false);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(RECENT_SEARCHES_STORE)
      .then((raw) => {
        if (live && !touched.current) setRecent(parseRecentSearches(raw));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const update = useCallback((next: (list: string[]) => string[]) => {
    touched.current = true;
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
