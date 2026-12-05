import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { ApiRequestError } from "../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../lib/api/client";
import type { ScheduledSpot } from "../../lib/api/types";
import { queryKeys } from "../../lib/query/queryKeys";

const NONE: ScheduledSpot[] = [];
export type CancelResult = "cancelled" | "published" | "failed";
// A waiting post leaves the list when the server publishes it.
const POLL_MS = 60_000;

// The signed-in person's posts that wait for their publish time.
export function useScheduledSpots(api: BespottedApi, userId: string) {
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => queryKeys.scheduledSpots(userId), [userId]);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => api.spots.scheduled({ signal }),
    enabled: !!userId,
    refetchInterval: POLL_MS,
  });

  const cancel = async (id: string): Promise<CancelResult> => {
    setCancellingId(id);
    try {
      await api.spots.cancelScheduled(id);
      // A reload that started before the cancel would bring the post back.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<ScheduledSpot[]>(queryKey, (list) =>
        list?.filter((item) => item.id !== id),
      );
      return "cancelled";
    } catch (error) {
      void queryClient.invalidateQueries({ queryKey });
      // The server no longer has it as a waiting post: it went out a moment ago.
      return error instanceof ApiRequestError && error.status === 404 ? "published" : "failed";
    } finally {
      setCancellingId(null);
    }
  };

  return {
    items: query.data ?? NONE,
    failed: query.isError && !query.data,
    retry: () => void query.refetch(),
    cancel,
    cancellingId,
  };
}
