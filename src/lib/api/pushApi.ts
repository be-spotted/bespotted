import { jsonBody, readJson, type ApiRequest } from "./request";

export type PushLocale = "pl" | "en";

export type PushRegistration =
  | { platform: "android" | "ios"; token: string; locale: PushLocale }
  | {
      platform: "web";
      endpoint: string;
      keys: { p256dh: string; auth: string };
      locale: PushLocale;
    };

export type PushUnregistration = { token: string } | { endpoint: string };

export type PushConfig = { webPushPublicKey: string | null };

export function createPushApi(request: ApiRequest) {
  return {
    config: async () => readJson<PushConfig>(await request("/api/push/config")),
    register: async (input: PushRegistration) => {
      await request("/api/push/register", jsonBody("POST", input));
    },
    unregister: async (input: PushUnregistration) => {
      await request("/api/push/unregister", jsonBody("POST", input));
    },
  };
}

export type PushApi = ReturnType<typeof createPushApi>;
