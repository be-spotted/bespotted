import AsyncStorage from "@react-native-async-storage/async-storage";

import { SPOTS_CACHE_STORE } from "../../../lib/configConstants";
import { profileCacheStoreKey, recentProfilesStoreKey } from "../../profile/profileCache";
import { spotCacheScopeFor, spotCacheStoreKey } from "../../spots/storage";
import { COMPOSER_DRAFT_STORE } from "../composer/useComposerDraftMemory";
import { RECENT_SEARCHES_STORE } from "../search/recentSearches";

// Followers-only posts and the profile stay readable on a shared device after
// sign-out unless this account's caches go with it.
export async function forgetAccountCaches(userId: string) {
  if (!userId) return;
  await AsyncStorage.multiRemove([
    SPOTS_CACHE_STORE,
    spotCacheStoreKey(`user:${userId}`),
    spotCacheStoreKey(spotCacheScopeFor(`user:${userId}`, true)),
    profileCacheStoreKey(userId),
    recentProfilesStoreKey(userId),
    RECENT_SEARCHES_STORE,
    COMPOSER_DRAFT_STORE,
  ]).catch(() => undefined);
}

export async function signOutAndForget(
  clerk: { signOut: () => unknown } | null | undefined,
  userId: string,
) {
  // First: on web sign-out reloads the page.
  await forgetAccountCaches(userId);
  await clerk?.signOut();
}
