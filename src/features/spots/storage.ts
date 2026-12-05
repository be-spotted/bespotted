import AsyncStorage from "@react-native-async-storage/async-storage";

import type { Reply, Spot, SpotVisibility } from "../../app/types";
import type { FeedArea } from "../map/feed/feedArea";
import {
  DEFAULT_SPOT_TTL_HOURS,
  DEMO_SAVED_SPOTS_STORE,
  PENDING_SPOT_DELETES_STORE,
  SPOTS_CACHE_LIMIT,
  SPOTS_CACHE_STORE,
} from "../../lib/configConstants";
import {
  MAX_PENDING_SPOT_DELETES,
  parsePendingSpotDeleteIds,
  pendingSpotDeletesStoreKey as scopedPendingSpotDeletesStoreKey,
} from "./pendingSpotDeletes";

export const defaultExpiresAtFor = (createdAt: string) => {
  const createdAtMs = new Date(createdAt).getTime();
  const base = Number.isFinite(createdAtMs) ? createdAtMs : Date.now();
  return new Date(base + DEFAULT_SPOT_TTL_HOURS * 3600000).toISOString();
};

export const isSpotActive = (spot: Pick<Spot, "expiresAt">) => {
  if (!spot.expiresAt) return true;
  const expiresAtMs = new Date(spot.expiresAt).getTime();
  return !Number.isFinite(expiresAtMs) || expiresAtMs > Date.now();
};

export const normalizeSpotList = (
  items: Spot[],
  options?: { includeExpired?: boolean },
) => {
  const seen = new Set<string>();
  return items
    .filter(
      (spot) =>
        !!spot?.id &&
        Number.isFinite(spot.latitude) &&
        Number.isFinite(spot.longitude) &&
        !!spot.caption &&
        !!spot.createdAt,
    )
    .map((spot): Spot => {
      const visibility: SpotVisibility =
        spot.visibility === "followers" ? "followers" : "public";
      return {
        ...spot,
        expiresAt: spot.expiresAt || defaultExpiresAtFor(spot.createdAt),
        visibility,
        savesCount: Math.max(0, spot.savesCount ?? 0),
        saved: !!spot.saved,
      };
    })
    .filter((spot) => options?.includeExpired || isSpotActive(spot))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .filter((spot) => {
      if (seen.has(spot.id)) return false;
      seen.add(spot.id);
      return true;
    });
};

const normalizeSpotCache = (items: Spot[]) =>
  normalizeSpotList(items).slice(0, SPOTS_CACHE_LIMIT);

export const isLocalOnlySpot = (spot: Pick<Spot, "id">) =>
  spot.id.startsWith("seed-") || spot.id.startsWith("local-");

export const isLocalReply = (reply: Pick<Reply, "id">) =>
  reply.id.startsWith("seed-") || reply.id.startsWith("local-");

export const normalizeReply = (reply: Reply): Reply => ({
  ...reply,
  parentReplyId: reply.parentReplyId ?? null,
  likesCount: Math.max(0, reply.likesCount ?? 0),
  liked: !!reply.liked,
});

export const mergeReplies = (items: Reply[]) => {
  const byId = new Map<string, Reply>();
  items
    .filter((reply) => !!reply.id && !!reply.spotId && !!reply.body)
    .forEach((reply) => byId.set(reply.id, normalizeReply(reply)));
  return Array.from(byId.values()).sort((a, b) =>
    a.createdAt > b.createdAt ? 1 : -1,
  );
};

export const spotCacheStoreKey = (scope?: string) =>
  scope
    ? `${SPOTS_CACHE_STORE}:${encodeURIComponent(scope)}`
    : SPOTS_CACHE_STORE;

// The list without team posts is kept apart from the full one, so a cold
// start never shows the other setting's posts.
export const spotCacheScopeFor = (scope: string, hideOfficialPosts: boolean) =>
  hideOfficialPosts ? `${scope}:no-official` : scope;

export const pendingSpotDeletesStoreKey = (scope: string) =>
  scopedPendingSpotDeletesStoreKey(PENDING_SPOT_DELETES_STORE, scope);

// The list kept on the device, with the map area it was the list of (null:
// the list around the position).
export type CachedFeedList = { spots: Spot[]; area: FeedArea | null };

const isFeedArea = (value: unknown): value is FeedArea => {
  if (!value || typeof value !== "object") return false;
  const { center, radiusKm } = value as Partial<FeedArea>;
  return (
    Array.isArray(center) &&
    center.length === 2 &&
    center.every((part) => typeof part === "number" && Number.isFinite(part)) &&
    typeof radiusKm === "number" &&
    Number.isFinite(radiusKm) &&
    radiusKm > 0
  );
};

export const readSpotCache = async (scope?: string): Promise<CachedFeedList> => {
  try {
    const value = await AsyncStorage.getItem(spotCacheStoreKey(scope));
    if (!value) return { spots: [], area: null };
    const parsed = JSON.parse(value) as { spots?: Spot[]; area?: unknown } | Spot[];
    const cached = Array.isArray(parsed) ? parsed : parsed.spots;
    const area = !Array.isArray(parsed) && isFeedArea(parsed.area) ? parsed.area : null;
    return { spots: normalizeSpotCache(Array.isArray(cached) ? cached : []), area };
  } catch {
    return { spots: [], area: null };
  }
};

export const writeSpotCache = async (items: Spot[], scope?: string, area: FeedArea | null = null) => {
  const spots = normalizeSpotCache(items);
  const storeKey = spotCacheStoreKey(scope);
  try {
    if (!spots.length) {
      await AsyncStorage.removeItem(storeKey);
      return;
    }
    await AsyncStorage.setItem(
      storeKey,
      JSON.stringify({ savedAt: new Date().toISOString(), spots, area }),
    );
  } catch {}
};

export const readDemoSavedSpotIds = async () => {
  try {
    const value = await AsyncStorage.getItem(DEMO_SAVED_SPOTS_STORE);
    if (!value) return new Set<string>();
    const parsed = JSON.parse(value) as string[];
    return new Set(Array.isArray(parsed) ? parsed.filter(Boolean) : []);
  } catch {
    return new Set<string>();
  }
};

export const writeDemoSavedSpotIds = async (ids: Set<string>) => {
  try {
    const list = Array.from(ids).filter(Boolean);
    if (!list.length) {
      await AsyncStorage.removeItem(DEMO_SAVED_SPOTS_STORE);
      return;
    }
    await AsyncStorage.setItem(DEMO_SAVED_SPOTS_STORE, JSON.stringify(list));
  } catch {}
};

export const applySavedSpotIds = (items: Spot[], ids: Set<string>) =>
  items.map((spot) => {
    const saved = ids.has(spot.id);
    const currentCount = Math.max(0, spot.savesCount ?? 0);
    return {
      ...spot,
      saved,
      savesCount: saved && !spot.saved ? currentCount + 1 : currentCount,
    };
  });

export const readPendingSpotDeletes = async (scope: string) => {
  const storeKey = pendingSpotDeletesStoreKey(scope);
  try {
    const value = await AsyncStorage.getItem(storeKey);
    if (value) return parsePendingSpotDeleteIds(value);

    const legacyValue = await AsyncStorage.getItem(PENDING_SPOT_DELETES_STORE);
    const legacyIds = parsePendingSpotDeleteIds(legacyValue);
    if (legacyIds.size) {
      await AsyncStorage.setItem(storeKey, JSON.stringify([...legacyIds]));
    }
    if (legacyValue !== null) {
      await AsyncStorage.removeItem(PENDING_SPOT_DELETES_STORE);
    }
    return legacyIds;
  } catch {
    return new Set<string>();
  }
};

export const writePendingSpotDeletes = async (
  ids: Set<string>,
  scope: string,
) => {
  const storeKey = pendingSpotDeletesStoreKey(scope);
  const list = Array.from(ids).filter(Boolean).slice(-MAX_PENDING_SPOT_DELETES);
  try {
    if (!list.length) {
      await AsyncStorage.removeItem(storeKey);
      return;
    }
    await AsyncStorage.setItem(storeKey, JSON.stringify(list));
  } catch {}
};

export const rememberPendingSpotDelete = async (id: string, scope: string) => {
  if (!id || isLocalOnlySpot({ id })) return;
  const ids = await readPendingSpotDeletes(scope);
  ids.add(id);
  await writePendingSpotDeletes(ids, scope);
};

export const forgetPendingSpotDelete = async (id: string, scope: string) => {
  if (!id) return;
  const ids = await readPendingSpotDeletes(scope);
  if (!ids.delete(id)) return;
  await writePendingSpotDeletes(ids, scope);
};
