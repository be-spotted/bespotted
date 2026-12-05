import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import type { AdminApi } from "@shared/lib/api/adminApi";

import { fetchDaysFor, statsView, type Range } from "./statsModel";

// The server keeps analytics answers for 15 minutes, so asking sooner only
// repeats the same numbers.
const AUDIENCE_STALE_MS = 5 * 60_000;

// The query keeps the range it was asked for, so while a new range loads the
// page keeps drawing the old one whole instead of a mix of both.
export const operatorStatsQuery = (admin: AdminApi, userId: string, range: Range) =>
  queryOptions({
    queryKey: ["operator-stats", userId, range],
    queryFn: async () => statsView(await admin.stats(fetchDaysFor(range)), range),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });

export const audienceQuery = (admin: AdminApi, userId: string, range: Range) =>
  queryOptions({
    queryKey: ["operator-audience", userId, range],
    queryFn: () => admin.audience(range),
    staleTime: AUDIENCE_STALE_MS,
  });

export const contentQuery = (admin: AdminApi, userId: string, range: Range) =>
  queryOptions({
    queryKey: ["operator-content", userId, range],
    queryFn: () => admin.content(range),
    staleTime: 60_000,
  });
