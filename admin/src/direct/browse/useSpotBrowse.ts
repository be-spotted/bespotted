import { useInfiniteQuery } from "@tanstack/react-query";

import type { AdminClient } from "../../auth/useAdminClient";
import { mergeBrowsePages, type BrowseFilters } from "./browseModel";
import { browseQuery } from "./browseQuery";

export function useSpotBrowse(client: AdminClient, userId: string, filters: BrowseFilters) {
  const query = useInfiniteQuery(browseQuery(client, userId, filters));
  const pages = query.data?.pages ?? [];
  return {
    items: mergeBrowsePages(pages),
    source: pages[0]?.source ?? null,
    error: query.error,
    loading: query.isPending,
    fetching: query.isFetching,
    hasMore: query.hasNextPage,
    loadingMore: query.isFetchingNextPage,
    loadMore: () => void query.fetchNextPage(),
    reload: () => void query.refetch(),
  };
}

export type SpotBrowse = ReturnType<typeof useSpotBrowse>;
