import type { ProfileTab, Spot, UserProfile, UserSummary } from "../../app/types";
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
  AccountDeletionResult,
  AccountExport,
  ApiCallOptions,
  AudienceOptions,
  CreatedProfile,
  FollowedPerson,
  HandleSuggestion,
  ProfileCreateInput,
  ProfileMediaKind,
  PrivacySettings,
  ProfileSearchResult,
  ProfileUpdateInput,
} from "./types";

export type ProfilePage = { cursor: string | null; limit: number };

export const profilePageQuery = (tab: ProfileTab, { cursor, limit }: ProfilePage) =>
  queryString({
    limit: Math.max(1, Math.floor(limit)),
    [tab === "spots" ? "cursorBefore" : "cursorAfter"]: cursor || undefined,
  });

export function createUsersApi(request: ApiRequest) {
  const userPath = (id: string, guest?: boolean) =>
    audiencePath(guest, `/users/${segment(id)}`);
  const page = async (
    userId: string,
    tab: ProfileTab,
    pageParams: ProfilePage,
    { guest, signal }: AudienceOptions = {},
  ) =>
    request(`${userPath(userId, guest)}/${tab}${profilePageQuery(tab, pageParams)}`, {
      signal,
    });

  return {
    get: async (id: string, { guest, signal }: AudienceOptions = {}) =>
      readJson<UserProfile>(await request(userPath(id, guest), { signal })),
    spotsPage: async (userId: string, pageParams: ProfilePage, options?: AudienceOptions) =>
      readJson<Spot[]>(await page(userId, "spots", pageParams, options)),
    peoplePage: async (
      userId: string,
      tab: Exclude<ProfileTab, "spots">,
      pageParams: ProfilePage,
      options?: AudienceOptions,
    ) => readJson<UserSummary[]>(await page(userId, tab, pageParams, options)),
    followBack: async (limit: number, { signal }: ApiCallOptions = {}) =>
      readJson<UserSummary[]>(
        await request(`/api/users/me/follow-back${queryString({ limit })}`, { signal }),
      ),
    // A guest uses the public route; a backend without it answers 404.
    search: async (
      q: string,
      limit: number,
      { guest, signal }: AudienceOptions = {},
    ) =>
      readJson<ProfileSearchResult[]>(
        await request(`${audiencePath(guest, "/users/search")}${queryString({ q, limit })}`, { signal }),
      ),
    handleSuggestion: async (name: string) =>
      readJson<HandleSuggestion>(
        await request(`/api/users/me/handle-suggestion${queryString({ name })}`),
      ),
    createMe: async (input: ProfileCreateInput) =>
      readJson<CreatedProfile>(
        await request("/api/users/me/profile", jsonBody("POST", input)),
      ),
    followed: async (limit: number, { signal }: ApiCallOptions = {}) =>
      readJson<FollowedPerson[]>(
        await request(`/api/users/me/followed${queryString({ limit })}`, { signal }),
      ),
    updateMe: async (input: ProfileUpdateInput) =>
      readJson<UserProfile>(await request("/api/users/me", jsonBody("PUT", input))),
    privacy: async ({ signal }: ApiCallOptions = {}) =>
      readJson<PrivacySettings>(await request("/api/users/me/privacy", { signal })),
    savePrivacy: async (settings: PrivacySettings) =>
      readJson<PrivacySettings>(
        await request("/api/users/me/privacy", jsonBody("PUT", settings)),
      ),
    removeAvatar: async () =>
      readJson<UserProfile>(await request("/api/users/me/avatar", { method: "DELETE" })),
    uploadMedia: async (kind: ProfileMediaKind, form: FormData) =>
      readJson<UserProfile>(
        await request(
          `/api/users/me/${kind}`,
          { method: "POST", body: form },
          { timeoutMs: LONG_REQUEST_TIMEOUT_MS },
        ),
      ),
    exportMe: async () =>
      readJson<AccountExport>(
        await request("/api/users/me/export", undefined, {
          timeoutMs: LONG_REQUEST_TIMEOUT_MS,
        }),
      ),
    deleteMe: async () =>
      readJson<AccountDeletionResult>(
        await request(
          "/api/users/me",
          { method: "DELETE" },
          { timeoutMs: LONG_REQUEST_TIMEOUT_MS },
        ),
      ),
    setFollowing: async (userId: string, following: boolean) => {
      await request(`${userPath(userId)}/follow`, {
        method: following ? "POST" : "DELETE",
      });
    },
    setBlocked: async (userId: string, blocked: boolean) => {
      await request(`${userPath(userId)}/block`, {
        method: blocked ? "POST" : "DELETE",
      });
    },
  };
}

