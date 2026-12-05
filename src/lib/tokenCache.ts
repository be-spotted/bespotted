export interface TokenCache {
  getToken: (key: string) => Promise<string | null>;
  saveToken: (key: string, token: string) => Promise<void>;
  clearToken?: (key: string) => Promise<void>;
}

export type BackingStore = {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
};

let lazyNativeStore: BackingStore | null = null;

const getNativeStore = (): BackingStore => {
  if (!lazyNativeStore) {
    const SecureStore = require("expo-secure-store");
    // The native constant is a number; iOS rejects any other value, and then
    // nothing is ever stored. AFTER_FIRST_UNLOCK keeps background refresh working.
    const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
    lazyNativeStore = {
      getItemAsync: (key) => SecureStore.getItemAsync(key, options),
      setItemAsync: (key, value) => SecureStore.setItemAsync(key, value, options),
      deleteItemAsync: (key) => SecureStore.deleteItemAsync(key, options),
    };
  }
  return lazyNativeStore;
};

export const createResilientTokenCache = (
  storeOrGetter: BackingStore | (() => BackingStore) = getNativeStore,
  delayFn: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms)),
): TokenCache => {
  const memoryCache = new Map<string, string>();
  const resolveStore = (): BackingStore =>
    typeof storeOrGetter === "function" ? storeOrGetter() : storeOrGetter;

  return {
    getToken: async (key: string): Promise<string | null> => {
      let store: BackingStore;
      try {
        store = resolveStore();
      } catch (error) {
        console.warn(`[tokenCache] Could not obtain SecureStore instance:`, error);
        return memoryCache.get(key) ?? null;
      }

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const item = await store.getItemAsync(key);
          if (item !== null && item !== undefined) {
            memoryCache.set(key, item);
            return item;
          }
          // If storage returns null, fallback to in-memory cache if available
          return memoryCache.get(key) ?? null;
        } catch (error) {
          if (attempt === 0) {
            await delayFn(100);
            continue;
          }
          console.warn(
            `[tokenCache] Transient error reading key "${key}" from SecureStore:`,
            error,
          );
          // CRITICAL: Never delete token on read failure (which standard Clerk token-cache does).
          // Return in-memory fallback if available to preserve user session.
          return memoryCache.get(key) ?? null;
        }
      }
      return memoryCache.get(key) ?? null;
    },

    saveToken: async (key: string, token: string): Promise<void> => {
      memoryCache.set(key, token);
      try {
        const store = resolveStore();
        await store.setItemAsync(key, token);
      } catch (error) {
        console.warn(
          `[tokenCache] Error saving key "${key}" to SecureStore:`,
          error,
        );
      }
    },

    clearToken: async (key: string): Promise<void> => {
      memoryCache.delete(key);
      try {
        const store = resolveStore();
        await store.deleteItemAsync(key);
      } catch (error) {
        console.warn(
          `[tokenCache] Error deleting key "${key}" from SecureStore:`,
          error,
        );
      }
    },
  };
};

export const tokenCache: TokenCache = createResilientTokenCache();
