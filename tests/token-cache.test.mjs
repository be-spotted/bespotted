import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createResilientTokenCache } from "../src/lib/tokenCache.ts";

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("resilient tokenCache saves to memory and store", async () => {
  const storeData = new Map();
  const mockStore = {
    getItemAsync: async (key) => storeData.get(key) ?? null,
    setItemAsync: async (key, val) => {
      storeData.set(key, val);
    },
    deleteItemAsync: async (key) => {
      storeData.delete(key);
    },
  };

  const cache = createResilientTokenCache(mockStore, async () => {});
  await cache.saveToken("__clerk_client_jwt", "jwt-test-token-123");

  assert.equal(storeData.get("__clerk_client_jwt"), "jwt-test-token-123");
  const retrieved = await cache.getToken("__clerk_client_jwt");
  assert.equal(retrieved, "jwt-test-token-123");
});

test("resilient tokenCache NEVER deletes stored token on read error", async () => {
  let deleteCalled = false;
  let attempts = 0;
  const mockStore = {
    getItemAsync: async () => {
      attempts++;
      throw new Error("KeyStore transient decrypt error (device locked/busy)");
    },
    setItemAsync: async () => {},
    deleteItemAsync: async () => {
      deleteCalled = true;
    },
  };

  const cache = createResilientTokenCache(mockStore, async () => {});
  // Prepopulate memory cache by saving a token
  await cache.saveToken("__clerk_client_jwt", "persisted-jwt-session");

  // Attempt reading when SecureStore throws
  const token = await cache.getToken("__clerk_client_jwt");

  // Must not have called deleteItemAsync (which default @clerk/expo does!)
  assert.equal(deleteCalled, false, "deleteItemAsync must never be called on read error");
  assert.equal(attempts, 2, "must retry transient read error once");
  assert.equal(token, "persisted-jwt-session", "must return in-memory token fallback");
});

test("resilient tokenCache clears both memory and store on explicit clearToken", async () => {
  const storeData = new Map();
  let deletedKey = null;
  const mockStore = {
    getItemAsync: async (key) => storeData.get(key) ?? null,
    setItemAsync: async (key, val) => {
      storeData.set(key, val);
    },
    deleteItemAsync: async (key) => {
      deletedKey = key;
      storeData.delete(key);
    },
  };

  const cache = createResilientTokenCache(mockStore, async () => {});
  await cache.saveToken("__clerk_client_jwt", "jwt-token-to-delete");
  assert.equal(await cache.getToken("__clerk_client_jwt"), "jwt-token-to-delete");

  await cache.clearToken("__clerk_client_jwt");
  assert.equal(deletedKey, "__clerk_client_jwt");
  assert.equal(await cache.getToken("__clerk_client_jwt"), null);
});

test("resilient tokenCache uses the numeric AFTER_FIRST_UNLOCK constant", () => {
  const tokenCacheSource = source("src/lib/tokenCache.ts");
  assert.match(
    tokenCacheSource,
    /keychainAccessible:\s*SecureStore\.AFTER_FIRST_UNLOCK/,
  );
  assert.doesNotMatch(tokenCacheSource, /"after_first_unlock"/);
});

test("AppRoot integrates resilient tokenCache and Clerk resourceCache", () => {
  const appRoot = source("src/app/AppRoot.tsx");
  assert.match(appRoot, /import\s*\{\s*tokenCache\s*\}\s*from\s*["']\.\.\/lib\/tokenCache["']/);
  assert.match(appRoot, /import\s*\{\s*resourceCache\s*\}\s*from\s*["']@clerk\/expo\/resource-cache["']/);
  assert.match(appRoot, /tokenCache=\{tokenCache\}/);
  assert.match(appRoot, /__experimental_resourceCache=\{resourceCache\}/);
});

test("AuthGate timeout gives physical mobile devices sufficient initialization time", () => {
  const authGate = source("src/features/auth/AuthGate.tsx");
  const match = authGate.match(/const AUTH_LOAD_TIMEOUT_MS = (\d+[\d_]*);/);
  assert.ok(match, "AUTH_LOAD_TIMEOUT_MS must be defined");
  const timeoutMs = Number(match[1].replace(/_/g, ""));
  assert.ok(
    timeoutMs >= 15_000,
    `AUTH_LOAD_TIMEOUT_MS must be at least 15,000 ms to avoid premature guest fallbacks (current: ${timeoutMs})`,
  );
});

test("app.config.ts excludes SecureStore from Android backup to prevent corrupted credentials", () => {
  const config = source("app.config.ts");
  assert.match(config, /configureAndroidBackup:\s*true/);
});
