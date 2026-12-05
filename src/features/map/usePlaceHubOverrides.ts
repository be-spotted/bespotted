import { useQuery } from "@tanstack/react-query";

import type { PlaceHubOverride } from "./placeHubs";
import type { BespottedApi } from "../../lib/api/client";
import { queryKeys } from "../../lib/query/queryKeys";

// Edits from the operator panel are rare, so the list rarely needs a refetch.
const OVERRIDES_STALE_MS = 10 * 60_000;
const NO_OVERRIDES: PlaceHubOverride[] = [];

const useOverridesQuery = (api: BespottedApi) =>
  useQuery({
    queryKey: queryKeys.placeHubOverrides,
    queryFn: () => api.placeHubs.list(),
    staleTime: OVERRIDES_STALE_MS,
  });

// The operator's place edits (added, renamed and hidden hubs), read by
// everyone for the map. The map waits for them before it first groups posts.
export function usePlaceHubOverrides(api: BespottedApi) {
  const query = useOverridesQuery(api);
  return {
    placeHubOverrides: query.data ?? NO_OVERRIDES,
    placeHubOverridesReady: query.isFetched || query.isError,
  };
}
