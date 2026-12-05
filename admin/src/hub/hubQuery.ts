import { queryOptions } from "@tanstack/react-query";

import type { AdminApi } from "@shared/lib/api/adminApi";

// The server keeps the calendar for a minute, so asking sooner changes nothing.
export const hubQuery = (admin: AdminApi, userId: string) =>
  queryOptions({
    queryKey: ["operator-calendar", userId],
    queryFn: () => admin.calendar(),
    staleTime: 60_000,
  });
