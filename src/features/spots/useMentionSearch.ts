import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import type { Spot } from "../../app/types";
import type { BespottedApi } from "../../lib/api/client";
import { copyOrOriginal } from "../../lib/imageSizes";
import { queryKeys } from "../../lib/query/queryKeys";

const DEBOUNCE_MS = 250;
const RESULT_LIMIT = 6;
const EMPTY: MentionSuggestion[] = [];

export type MentionSuggestion = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl?: string | null;
};

export type MentionSource = {
  api: BespottedApi;
  currentUserId: string;
  demo: boolean;
  readOnlyGuest: boolean;
  spots: Spot[];
};

// Demo mode has no server, so it suggests the authors of the demo posts, whose
// sample data has names but no handles.
export function demoMentionSuggestions(spots: Spot[], phrase: string): MentionSuggestion[] {
  const seen = new Map<string, MentionSuggestion>();
  for (const spot of spots) {
    const handle = spot.authorHandle || spot.authorName.toLowerCase().replace(/[^a-z0-9_]/g, "");
    if (handle.length < 3 || spot.isAnonymous || seen.has(handle)) continue;
    if (!handle.includes(phrase) && !spot.authorName.toLowerCase().includes(phrase)) continue;
    seen.set(handle, {
      id: spot.authorId,
      handle,
      displayName: spot.authorName,
      avatarUrl: copyOrOriginal(spot.authorAvatar, spot.authorAvatarSmallUrl),
    });
  }
  return [...seen.values()].slice(0, RESULT_LIMIT);
}

// People to mention for the phrase after "@", asked for once typing pauses.
export function useMentionSearch(source: MentionSource, phrase: string) {
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(phrase), phrase ? DEBOUNCE_MS : 0);
    return () => clearTimeout(timer);
  }, [phrase]);
  const remote = !source.demo && !source.readOnlyGuest && !!debounced;
  const results = useQuery({
    queryKey: queryKeys.mentionSearch(source.currentUserId, debounced),
    queryFn: async ({ signal }) =>
      (await source.api.users.search(debounced, RESULT_LIMIT, { signal }))
        .filter((profile) => !profile.mine)
        .map(({ id, handle, displayName, avatarUrl, avatarSmallUrl }) => ({
          id,
          handle,
          displayName,
          avatarUrl: copyOrOriginal(avatarUrl, avatarSmallUrl),
        })),
    enabled: remote,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
  const demo = useMemo(
    () => (source.demo && debounced ? demoMentionSuggestions(source.spots, debounced) : EMPTY),
    [debounced, source.demo, source.spots],
  );
  if (!phrase) return EMPTY;
  if (source.demo) return demo;
  return remote && !results.isError ? (results.data ?? EMPTY) : EMPTY;
}
