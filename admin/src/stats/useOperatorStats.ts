import { useQuery } from "@tanstack/react-query";

import type { AdminApi } from "@shared/lib/api/adminApi";

import type { Range } from "./statsModel";
import { operatorStatsQuery } from "./statsQueries";

export function useOperatorStats(admin: AdminApi, userId: string, range: Range) {
  const query = useQuery(operatorStatsQuery(admin, userId, range));
  return {
    view: query.data ?? null,
    error: query.isError ? query.error : null,
    loading: query.isPending,
    fetching: query.isFetching,
    stale: query.isPlaceholderData,
    updatedAt: query.dataUpdatedAt,
    refetch: () => void query.refetch(),
  };
}
