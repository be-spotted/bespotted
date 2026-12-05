import type { HubSummary, Reply, Spot } from "../../app/types";
import {
  audiencePath,
  jsonBody,
  LONG_REQUEST_TIMEOUT_MS,
  queryString,
  readJson,
  segment,
  type ApiRequest,
} from "./request";
import type {
  ApiCallOptions,
  AudienceOptions,
  HubListParams,
  LikeResult,
  NewReplyInput,
  ReplyPageCursor,
  SaveResult,
  ScheduledSpot,
  SpotListParams,
  SpotCitiesPage,
  SpotCitiesParams,
  SpotPointsPage,
  SpotPointsParams,
  SpotUpdateInput,
  SpotViewsInput,
} from "./types";
import type { UploadProgress } from "./uploadProgress";

type UploadOptions = { onUploadProgress?: UploadProgress };

export type ReplyPage = { cursor: ReplyPageCursor | null; limit: number };

export const repliesPageQuery = ({ cursor, limit }: ReplyPage) =>
  queryString({
    limit: Math.max(1, Math.floor(limit)),
    cursorAfter: cursor?.createdAt,
    cursorId: cursor?.id,
  });

export function createSpotsApi(request: ApiRequest) {
  const spotPath = (id: string, guest?: boolean) =>
    audiencePath(guest, `/spots/${segment(id)}`);

  return {
    hubs: async (params: HubListParams, { guest, signal }: AudienceOptions = {}) =>
      readJson<HubSummary[]>(
        await request(`${audiencePath(guest, "/hubs")}${queryString(params)}`, {
          signal,
        }),
      ),
    list: async (params: SpotListParams, { guest, signal }: AudienceOptions = {}) =>
      readJson<Spot[]>(
        await request(`${audiencePath(guest, "/spots")}${queryString(params)}`, {
          signal,
        }),
      ),
    points: async (params: SpotPointsParams, { guest, signal }: AudienceOptions = {}) =>
      readJson<SpotPointsPage>(
        await request(`${audiencePath(guest, "/spots/points")}${queryString(params)}`, {
          signal,
        }),
      ),
    cities: async (params: SpotCitiesParams, { guest, signal }: AudienceOptions = {}) =>
      readJson<SpotCitiesPage>(
        await request(`${audiencePath(guest, "/spots/cities")}${queryString(params)}`, {
          signal,
        }),
      ),
    get: async (id: string, { guest, signal }: AudienceOptions = {}) =>
      readJson<Spot>(await request(spotPath(id, guest), { signal })),
    create: async (form: FormData, { onUploadProgress }: UploadOptions = {}) =>
      readJson<Spot>(
        await request(
          "/api/spots",
          { method: "POST", body: form },
          { timeoutMs: LONG_REQUEST_TIMEOUT_MS, onUploadProgress },
        ),
      ),
    schedule: async (form: FormData, { onUploadProgress }: UploadOptions = {}) =>
      readJson<ScheduledSpot>(
        await request(
          "/api/spots/scheduled",
          { method: "POST", body: form },
          { timeoutMs: LONG_REQUEST_TIMEOUT_MS, onUploadProgress },
        ),
      ),
    scheduled: async ({ signal }: ApiCallOptions = {}) =>
      readJson<ScheduledSpot[]>(
        await request("/api/spots/scheduled", { signal }),
      ),
    cancelScheduled: async (id: string) => {
      await request(`/api/spots/scheduled/${segment(id)}`, { method: "DELETE" });
    },
    update: async (id: string, input: SpotUpdateInput) =>
      readJson<Spot>(await request(spotPath(id), jsonBody("PATCH", input))),
    remove: async (id: string) => {
      await request(spotPath(id), { method: "DELETE" });
    },
    toggleLike: async (id: string) =>
      readJson<LikeResult>(
        await request(`${spotPath(id)}/like`, { method: "POST" }),
      ),
    toggleSave: async (id: string) =>
      readJson<SaveResult>(
        await request(`${spotPath(id)}/save`, { method: "POST" }),
      ),
    replies: async (
      spotId: string,
      page: ReplyPage,
      { guest, signal }: AudienceOptions = {},
    ) =>
      readJson<Reply[]>(
        await request(`${spotPath(spotId, guest)}/replies${repliesPageQuery(page)}`, {
          signal,
        }),
      ),
    topReplies: async (spotIds: string[], { guest, signal }: AudienceOptions = {}) =>
      readJson<Reply[]>(
        await request(
          `${audiencePath(guest, "/spots/top-replies")}${queryString({ ids: spotIds.join(",") })}`,
          { signal },
        ),
      ),
    createReply: async (spotId: string, input: NewReplyInput) =>
      readJson<Reply>(
        await request(`${spotPath(spotId)}/replies`, jsonBody("POST", input)),
      ),
    updateReply: async (replyId: string, body: string) =>
      readJson<Reply>(
        await request(`/api/replies/${segment(replyId)}`, jsonBody("PATCH", { body })),
      ),
    removeReply: async (replyId: string) => {
      await request(`/api/replies/${segment(replyId)}`, { method: "DELETE" });
    },
    toggleReplyLike: async (replyId: string) =>
      readJson<LikeResult>(
        await request(`/api/replies/${segment(replyId)}/like`, { method: "POST" }),
      ),
    recordViews: async (input: SpotViewsInput, { guest }: AudienceOptions = {}) => {
      await request(audiencePath(guest, "/spots/views"), jsonBody("POST", input));
    },
  };
}

export type SpotsApi = ReturnType<typeof createSpotsApi>;
