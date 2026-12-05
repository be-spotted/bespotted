import { createAccountApi } from "./accountApi";
import { createAdminApi } from "./adminApi";
import { createMessagesApi } from "./messagesApi";
import { createPlaceHubsApi } from "./placeHubsApi";
import { createPushApi } from "./pushApi";
import { createApiRequest, type ApiRequest, type ApiRequestConfig } from "./request";
import { createSpotsApi } from "./spotsApi";
import { createUsersApi } from "./usersApi";

export function createBespottedApi(request: ApiRequest) {
  return {
    account: createAccountApi(request),
    admin: createAdminApi(request),
    messages: createMessagesApi(request),
    placeHubs: createPlaceHubsApi(request),
    push: createPushApi(request),
    spots: createSpotsApi(request),
    users: createUsersApi(request),
  };
}

export type BespottedApi = ReturnType<typeof createBespottedApi>;

export const createBespottedApiClient = (config: ApiRequestConfig) =>
  createBespottedApi(createApiRequest(config));
