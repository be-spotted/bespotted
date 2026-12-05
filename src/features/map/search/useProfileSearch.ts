import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import type { ProfileSearchSuggestion } from "../../../app/types";
import { ApiRequestError } from "../../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../../lib/api/client";
import { queryKeys } from "../../../lib/query/queryKeys";
import { searchScope } from "./searchScope";

const DEBOUNCE_MS = 250;
const RESULT_LIMIT = 6;
const MIN_PHRASE_LENGTH = 2;
const EMPTY: ProfileSearchSuggestion[] = [];

export type ProfileSearchInput = {
  api: BespottedApi;
  currentUserId: string;
  demo: boolean;
  readOnlyGuest: boolean;
  query: string;
  // Web: a guest searches people through the public route.
  guestSearch?: boolean;
};

// An older backend has no public people search: it answers 404 for it.
class PeopleSearchMissing extends Error {}

export function useProfileSearch({
  api,
  currentUserId,
  demo,
  readOnlyGuest,
  query,
  guestSearch = false,
}: ProfileSearchInput) {
  const phrase = searchScope(query).profilePhrase;
  const [routeMissing, setRouteMissing] = useState(false);
  const guestCanSearch = guestSearch && !routeMissing;
  const searchable = !demo && (!readOnlyGuest || guestCanSearch) && phrase.length >= MIN_PHRASE_LENGTH;
  const [debouncedPhrase, setDebouncedPhrase] = useState("");
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (searchable) return;
    if (debouncedPhrase) {
      setDebouncedPhrase("");
      setRun((current) => current + 1);
    }
  }, [debouncedPhrase, searchable]);

  useEffect(() => {
    if (!searchable) return;
    const timer = setTimeout(() => setDebouncedPhrase(phrase), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [phrase, searchable]);

  const settled = searchable && debouncedPhrase === phrase;
  const results = useQuery({
    queryKey: queryKeys.profileSearch(currentUserId, debouncedPhrase),
    queryFn: async ({ signal }) => {
      const found = await api.users
        .search(debouncedPhrase, RESULT_LIMIT, { guest: readOnlyGuest, signal })
        .catch((error: unknown) => {
          if (readOnlyGuest && error instanceof ApiRequestError && error.status === 404) {
            throw new PeopleSearchMissing();
          }
          throw error;
        });
      return found.map(
        (profile): ProfileSearchSuggestion => ({
          kind: "profile",
          id: profile.id,
          title: profile.displayName,
          subtitle: `@${profile.handle}`,
          avatarUrl: profile.avatarUrl,
        }),
      );
    },
    retry: (count, error) => !(error instanceof PeopleSearchMissing) && count < 3,
    enabled: settled,
    staleTime: 0,
    meta: { run },
    placeholderData: (previous, previousQuery) =>
      previousQuery?.meta?.run === run ? keepPreviousData(previous) : undefined,
  });

  const missing = results.error instanceof PeopleSearchMissing;
  useEffect(() => {
    if (missing) setRouteMissing(true);
  }, [missing]);

  return {
    // A guest who cannot search people here: the app, or a backend without
    // the public route.
    peopleSearchUnavailable: readOnlyGuest && (!guestCanSearch || missing),
    profileSearchLoading: settled && results.isFetching,
    // The phrase has no answer yet: still in the debounce or on its way.
    profileSearchPending: searchable && (!settled || results.isFetching),
    profileSearchSuggestions:
      searchable && !results.isError ? (results.data ?? EMPTY) : EMPTY,
  };
}
