import type { PlaceHubOverride } from "../../features/map/placeHubs";
import { jsonBody, readJson, segment, type ApiRequest } from "./request";

export type NewPlaceHubOverride = Omit<PlaceHubOverride, "id">;
export type PlaceHubOverrideChange = {
  name?: string;
  latitude?: number;
  longitude?: number;
  radiusMeters?: number;
};

export function createPlaceHubsApi(request: ApiRequest) {
  return {
    list: async (): Promise<PlaceHubOverride[]> => {
      const result = await readJson<unknown>(await request("/api/place-hubs"));
      return Array.isArray(result) ? (result as PlaceHubOverride[]) : [];
    },
    create: async (input: NewPlaceHubOverride) =>
      readJson<PlaceHubOverride>(await request("/api/admin/place-hubs", jsonBody("POST", input))),
    update: async (id: string, change: PlaceHubOverrideChange) =>
      readJson<PlaceHubOverride>(
        await request(`/api/admin/place-hubs/${segment(id)}`, jsonBody("PATCH", change)),
      ),
    remove: async (id: string) => {
      await request(`/api/admin/place-hubs/${segment(id)}`, { method: "DELETE" });
    },
  };
}

export type PlaceHubsApi = ReturnType<typeof createPlaceHubsApi>;
