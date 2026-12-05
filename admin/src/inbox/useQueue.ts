import { useInfiniteQuery } from "@tanstack/react-query";

import type { ModerationInboxTab } from "@shared/features/moderation/types";
import type { ApiRequest } from "@shared/lib/api/request";

import { queueQuery } from "./queueQuery";
import { mergePages, queueCapped, queueCount } from "./queues";

export function useQueue(request: ApiRequest, userId: string, tab: ModerationInboxTab, enabled: boolean) {
  const query = useInfiniteQuery({ ...queueQuery(request, userId, tab), enabled });
  const pages = query.data?.pages ?? [];
  const items = mergePages(pages);
  return {
    items,
    count: queueCount(items, query.hasNextPage || queueCapped(tab, pages)),
    capped: queueCapped(tab, pages),
    error: query.error,
    loading: query.isPending && enabled,
    fetching: query.isFetching,
    hasMore: query.hasNextPage,
    loadingMore: query.isFetchingNextPage,
    loadMore: () => void query.fetchNextPage(),
    reload: () => void query.refetch(),
  };
}

export type Queue = ReturnType<typeof useQueue>;
