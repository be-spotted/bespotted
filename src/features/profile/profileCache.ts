import AsyncStorage from "@react-native-async-storage/async-storage";

import type { UserProfile } from "../../app/types";

const PROFILE_CACHE_PREFIX = "bespotted.profile.cache.v1";

export const profileCacheStoreKey = (userId: string) =>
  `${PROFILE_CACHE_PREFIX}.${userId}`;

export const recentProfilesStoreKey = (userId: string) =>
  `bespotted.profile.recent.v1.${userId}`;

const isCachedProfile = (
  value: unknown,
  userId: string,
): value is UserProfile => {
  if (!value || typeof value !== "object") return false;
  const profile = value as Partial<UserProfile>;
  return (
    profile.id === userId &&
    profile.mine === true &&
    typeof profile.displayName === "string" &&
    typeof profile.bio === "string" &&
    typeof profile.spotsCount === "number" &&
    typeof profile.followersCount === "number" &&
    typeof profile.followingCount === "number"
  );
};

export async function readCachedOwnProfile(
  userId: string,
): Promise<UserProfile | null> {
  if (!userId) return null;
  try {
    const stored = await AsyncStorage.getItem(profileCacheStoreKey(userId));
    if (!stored) return null;
    const parsed: unknown = JSON.parse(stored);
    return isCachedProfile(parsed, userId) ? parsed : null;
  } catch {
    return null;
  }
}

export async function writeCachedOwnProfile(profile: UserProfile) {
  if (!profile.id || !profile.mine) return;
  await AsyncStorage.setItem(
    profileCacheStoreKey(profile.id),
    JSON.stringify(profile),
  );
}
