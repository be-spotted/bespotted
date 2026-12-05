import { useAuth } from "@clerk/clerk-react";
import { useMemo } from "react";

import { createAdminApi, type AdminApi } from "@shared/lib/api/adminApi";
import { createPlaceHubsApi, type PlaceHubsApi } from "@shared/lib/api/placeHubsApi";
import { createApiRequest, type ApiRequest } from "@shared/lib/api/request";
import { createSpotsApi, type SpotsApi } from "@shared/lib/api/spotsApi";

import { API_URL } from "../config";

export type AdminClient = { request: ApiRequest; admin: AdminApi; placeHubs: PlaceHubsApi; spots: SpotsApi };

export function useAdminClient(): AdminClient {
  const { getToken } = useAuth();
  return useMemo(() => {
    const request = createApiRequest({
      baseUrl: API_URL,
      getToken: (skipCache = false) => getToken(skipCache ? { skipCache: true } : undefined),
      refreshOnUnauthorized: true,
    });
    return {
      request,
      admin: createAdminApi(request),
      placeHubs: createPlaceHubsApi(request),
      spots: createSpotsApi(request),
    };
  }, [getToken]);
}
