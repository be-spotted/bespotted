import { infiniteQueryOptions } from "@tanstack/react-query";

import type { AdminClient } from "../../auth/useAdminClient";
import {
  FALLBACK_SORT,
  browseLimit,
  fallbackNext,
  fromPublicSpot,
  missingRoute,
  type BrowseCursor,
  type BrowseFilters,
  type BrowsePage,
} from "./browseModel";

export const browseKey = (userId: string) => ["spot-browse", userId] as const;

// The signed-in list has visible posts only, so "hidden" finds none there.
async function fallbackPage(client: AdminClient, { sort, state }: BrowseFilters, cursor: BrowseCursor | null): Promise<BrowsePage> {
  if (state === "hidden") return { source: "fallback", items: [], next: null };
  const limit = browseLimit(cursor === null);
  const spots = await client.spots.list({
    sort: FALLBACK_SORT[sort],
    limit,
    cursorBefore: cursor?.source === "fallback" ? cursor.before : undefined,
    cursorId: cursor?.source === "fallback" ? cursor.id : undefined,
  });
  const items = spots.map(fromPublicSpot);
  return { source: "fallback", items, next: fallbackNext(items, limit) };
}

async function loadPage(client: AdminClient, filters: BrowseFilters, cursor: BrowseCursor | null): Promise<BrowsePage> {
  if (cursor?.source === "fallback") return fallbackPage(client, filters, cursor);
  try {
    const page = await client.admin.listSpots({
      sort: filters.sort,
      state: filters.state,
      cursor: cursor?.cursor ?? null,
      limit: browseLimit(cursor === null),
    });
    return {
      source: "admin",
      items: page.items,
      next: page.nextCursor ? { source: "admin", cursor: page.nextCursor } : null,
    };
  } catch (error) {
    if (cursor === null && missingRoute(error)) return fallbackPage(client, filters, null);
    throw error;
  }
}

export const browseQuery = (client: AdminClient, userId: string, filters: BrowseFilters) =>
  infiniteQueryOptions({
    queryKey: [...browseKey(userId), filters.sort, filters.state],
    initialPageParam: null as BrowseCursor | null,
    queryFn: ({ pageParam }) => loadPage(client, filters, pageParam),
    getNextPageParam: (last) => last.next,
  });
