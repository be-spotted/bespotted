import type { AppLanguage } from "../app/types";

// People search needs a session (`/api/users/search` is not a public route),
// so a guest's "@name" gets a calm line instead of an empty list.
type SearchCopy = {
  nothingFound: (query: string) => string;
  peopleNeedAccount: string;
  recentTitle: string;
  recentClear: string;
  recentRemove: (query: string) => string;
};

export const SEARCH_COPY: Record<AppLanguage, SearchCopy> = {
  pl: {
    nothingFound: (query) => `Nic nie znaleziono dla „${query}”.`,
    peopleNeedAccount: "Szukanie osób wymaga konta.",
    recentTitle: "Ostatnie wyszukiwania",
    recentClear: "Wyczyść",
    recentRemove: (query) => `Usuń „${query}” z ostatnich`,
  },
  en: {
    nothingFound: (query) => `Nothing found for "${query}".`,
    peopleNeedAccount: "Finding people needs an account.",
    recentTitle: "Recent searches",
    recentClear: "Clear all",
    recentRemove: (query) => `Remove "${query}" from recent`,
  },
};
