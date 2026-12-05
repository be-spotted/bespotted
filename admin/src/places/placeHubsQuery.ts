import { queryOptions } from "@tanstack/react-query";

import type { PlaceHubOverride } from "@shared/features/map/placeHubs";
import { readJson, type ApiRequest } from "@shared/lib/api/request";

export const placeHubsKey = (userId: string) => ["place-hubs", userId] as const;

// The public list allows browser caching for 60 s, so the panel reads it past
// the cache and patches its own copy after each edit.
const loadHubs = async (request: ApiRequest) => {
  const rows = await readJson<unknown>(await request("/api/place-hubs", { cache: "no-store" }));
  return Array.isArray(rows) ? (rows as PlaceHubOverride[]) : [];
};

export const placeHubsQuery = (request: ApiRequest, userId: string) =>
  queryOptions({ queryKey: placeHubsKey(userId), queryFn: () => loadHubs(request) });
