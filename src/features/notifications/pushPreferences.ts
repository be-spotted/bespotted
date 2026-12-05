export const PUSH_STATE_STORE = "bespotted.push.v1";

export type PushPermission = "granted" | "denied" | "undetermined";

export type PushUserPreference = {
  enabled: boolean;
  decidedAt: string;
};

export type PushDeviceState = {
  launches: number;
  users: Record<string, PushUserPreference>;
  registeredToken: { value: string; userId: string } | null;
  lastUserId: string;
};

export type KeyValueStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};

export const emptyPushState = (): PushDeviceState => ({
  launches: 0,
  users: {},
  registeredToken: null,
  lastUserId: "",
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function parsePushState(raw: string | null): PushDeviceState {
  if (!raw) return emptyPushState();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return emptyPushState();
  }
  if (!isRecord(parsed)) return emptyPushState();
  const launches =
    typeof parsed.launches === "number" && Number.isFinite(parsed.launches)
      ? Math.max(0, Math.floor(parsed.launches))
      : 0;
  const users: Record<string, PushUserPreference> = {};
  if (isRecord(parsed.users)) {
    for (const [userId, preference] of Object.entries(parsed.users)) {
      if (
        isRecord(preference) &&
        typeof preference.enabled === "boolean" &&
        typeof preference.decidedAt === "string"
      ) {
        users[userId] = {
          enabled: preference.enabled,
          decidedAt: preference.decidedAt,
        };
      }
    }
  }
  const token = parsed.registeredToken;
  const registeredToken =
    isRecord(token) &&
    typeof token.value === "string" &&
    typeof token.userId === "string"
      ? { value: token.value, userId: token.userId }
      : null;
  const lastUserId = typeof parsed.lastUserId === "string" ? parsed.lastUserId : "";
  return { launches, users, registeredToken, lastUserId };
}

export async function loadPushState(storage: KeyValueStorage) {
  try {
    return parsePushState(await storage.getItem(PUSH_STATE_STORE));
  } catch {
    return emptyPushState();
  }
}

/** Null when storage cannot be read or holds nothing, unlike loadPushState. */
export async function loadStoredPushState(storage: KeyValueStorage) {
  try {
    const raw = await storage.getItem(PUSH_STATE_STORE);
    return raw ? parsePushState(raw) : null;
  } catch {
    return null;
  }
}

export async function savePushState(storage: KeyValueStorage, state: PushDeviceState) {
  try {
    await storage.setItem(PUSH_STATE_STORE, JSON.stringify(state));
  } catch {
    // Push still works for this session; the choice is asked again later.
  }
}

export const withPreference = (
  state: PushDeviceState,
  userId: string,
  enabled: boolean,
  now: Date,
): PushDeviceState => ({
  ...state,
  users: {
    ...state.users,
    [userId]: { enabled, decidedAt: now.toISOString() },
  },
});

export type PushPromptInput = {
  state: PushDeviceState;
  userId: string;
  followingCount: number;
  permission: PushPermission;
};

/**
 * Offer push once per account, never on the first app launch, and only to
 * someone who follows at least one person: that is what push is about.
 */
export function shouldOfferPushPrompt({
  state,
  userId,
  followingCount,
  permission,
}: PushPromptInput) {
  if (!userId) return false;
  if (state.users[userId]) return false;
  if (permission === "denied") return false;
  if (followingCount < 1) return false;
  return state.launches >= 2;
}

const SPOT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function spotIdFromPushData(data: unknown): string | null {
  if (!isRecord(data)) return null;
  const spotId = data.spotId;
  return typeof spotId === "string" && SPOT_ID_PATTERN.test(spotId) ? spotId : null;
}

export const NOTIFICATIONS_PUSH_PATH = "/notifications";

export const isNotificationsPushData = (data: unknown) =>
  isRecord(data) && data.path === NOTIFICATIONS_PUSH_PATH;
