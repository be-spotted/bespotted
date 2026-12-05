import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";

import type { BespottedApi } from "@shared/lib/api/client";
import type { FollowedPerson } from "@shared/lib/api/types";
import { queryKeys } from "@shared/lib/query/queryKeys";

const LIMIT = 5;
const POLL_MS = 60_000;
const NONE: FollowedPerson[] = [];

type FollowedPeopleInput = {
  api: BespottedApi;
  userId: string;
  enabled: boolean;
  openProfileId: string | null;
};

// Up to five people the account follows, newest post first, for the wide rail.
export function useFollowedPeople({ api, userId, enabled, openProfileId }: FollowedPeopleInput) {
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => queryKeys.followedPeople(userId), [userId]);
  const active = enabled && !!userId;
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => api.users.followed(LIMIT, { signal }),
    enabled: active,
    refetchInterval: POLL_MS,
  });
  const people = active ? (query.data ?? NONE) : NONE;

  // Opening a profile marks it seen on the server; the dot goes at once.
  useEffect(() => {
    if (!openProfileId || !people.some((person) => person.id === openProfileId && person.unseen)) return;
    queryClient.setQueryData<FollowedPerson[]>(queryKey, (list) =>
      list?.map((person) => (person.id === openProfileId ? { ...person, unseen: false } : person)),
    );
  }, [openProfileId, people, queryClient, queryKey]);

  // Follows change inside the profile panel, so the list reloads when it moves on.
  const lastOpen = useRef(openProfileId);
  useEffect(() => {
    const left = lastOpen.current;
    lastOpen.current = openProfileId;
    if (active && left && left !== openProfileId) void queryClient.invalidateQueries({ queryKey });
  }, [active, openProfileId, queryClient, queryKey]);

  return people;
}
