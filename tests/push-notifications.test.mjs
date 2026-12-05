import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  PUSH_STATE_STORE,
  emptyPushState,
  loadPushState,
  parsePushState,
  savePushState,
  shouldOfferPushPrompt,
  spotIdFromPushData,
  withPreference,
} = await import("../src/features/notifications/pushPreferences.ts");
const {
  operatorPanelLink,
  operatorTabFromPath,
  operatorTabFromPushData,
} = await import("../src/features/moderation/operatorInboxRequest.ts");
const { createBespottedApiClient } = await import("../src/lib/api/client.ts");

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => {
      values.set(key, value);
    },
  };
}

const NOW = new Date("2026-11-03T12:00:00Z");

test("push state survives a round trip and rejects junk", async () => {
  const storage = memoryStorage();
  const state = withPreference(
    { ...emptyPushState(), launches: 3, registeredToken: { value: "ExponentPushToken[a]", userId: "u1" } },
    "u1",
    true,
    NOW,
  );
  await savePushState(storage, state);
  assert.deepEqual(await loadPushState(storage), state);

  assert.deepEqual(parsePushState("not json"), emptyPushState());
  assert.deepEqual(parsePushState("[]"), emptyPushState());
  const mixed = parsePushState(
    JSON.stringify({
      launches: -4,
      users: { good: { enabled: false, decidedAt: "x" }, bad: { enabled: "yes" } },
      registeredToken: { value: 5 },
    }),
  );
  assert.equal(mixed.launches, 0);
  assert.deepEqual(Object.keys(mixed.users), ["good"]);
  assert.equal(mixed.registeredToken, null);
});

test("a broken store falls back to an empty state instead of throwing", async () => {
  const failing = {
    getItem: async () => {
      throw new Error("disk");
    },
    setItem: async () => {
      throw new Error("disk");
    },
  };
  assert.deepEqual(await loadPushState(failing), emptyPushState());
  await savePushState(failing, emptyPushState());
  const storage = memoryStorage({ [PUSH_STATE_STORE]: "{" });
  assert.deepEqual(await loadPushState(storage), emptyPushState());
});

test("the prompt waits for a second launch and a followed account, once per user", () => {
  const base = { ...emptyPushState(), launches: 2 };
  const offer = (overrides) =>
    shouldOfferPushPrompt({
      state: base,
      userId: "u1",
      followingCount: 1,
      permission: "undetermined",
      ...overrides,
    });

  assert.equal(offer({}), true);
  assert.equal(offer({ state: { ...base, launches: 1 } }), false, "never on the first launch");
  assert.equal(offer({ followingCount: 0 }), false, "nothing to notify about yet");
  assert.equal(offer({ userId: "" }), false, "guests are never asked");
  assert.equal(offer({ permission: "denied" }), false, "the system would not show it");
  assert.equal(offer({ permission: "granted" }), true, "older Android grants by default");

  const declined = withPreference(base, "u1", false, NOW);
  assert.equal(offer({ state: declined }), false, "a decision is final");
  assert.equal(offer({ state: declined, userId: "u2" }), true, "another account decides for itself");
});

test("a preference belongs to one account only", () => {
  const state = withPreference(emptyPushState(), "u1", true, NOW);
  assert.equal(state.users.u1.enabled, true);
  assert.equal(state.users.u2, undefined);
  assert.equal(state.users.u1.decidedAt, NOW.toISOString());
});

test("only a plain spot id from push data can open a spot", () => {
  assert.equal(spotIdFromPushData({ spotId: "3f2a-91_x" }), "3f2a-91_x");
  for (const data of [
    null,
    "spot",
    { spotId: 7 },
    { spotId: "" },
    { spotId: "../admin" },
    { spotId: "a b" },
    { spotId: "x".repeat(129) },
    { path: "/spots/abc" },
  ]) {
    assert.equal(spotIdFromPushData(data), null, JSON.stringify(data));
  }
});

test("push API calls the backend contract", async () => {
  const calls = [];
  const api = createBespottedApiClient({
    baseUrl: "https://api.test",
    refreshOnUnauthorized: false,
    getToken: async () => null,
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return url.endsWith("/config")
        ? new Response(JSON.stringify({ webPushPublicKey: null }), { status: 200 })
        : new Response(null, { status: 204 });
    },
  });

  assert.deepEqual(await api.push.config(), { webPushPublicKey: null });
  await api.push.register({ platform: "android", token: "ExponentPushToken[a]", locale: "pl" });
  await api.push.unregister({ token: "ExponentPushToken[a]" });

  assert.deepEqual(
    calls.map((call) => [call.init?.method ?? "GET", call.url]),
    [
      ["GET", "https://api.test/api/push/config"],
      ["POST", "https://api.test/api/push/register"],
      ["POST", "https://api.test/api/push/unregister"],
    ],
  );
  assert.deepEqual(JSON.parse(calls[1].init.body), {
    platform: "android",
    token: "ExponentPushToken[a]",
    locale: "pl",
  });
  assert.equal(calls[2].init.headers.Authorization, undefined, "unregister works signed out");
});

const { createPushSync } = await import("../src/features/notifications/pushSync.ts");

function syncHarness({ tokens = ["ExponentPushToken[t1]"], failRegister = false } = {}) {
  const storage = memoryStorage();
  const calls = [];
  let trayCleared = 0;
  let release = null;
  const gate = { hold: false };
  const api = {
    register: async (input) => {
      calls.push(["register", input.token, input.locale]);
      if (gate.hold) await new Promise((resolve) => (release = resolve));
      if (failRegister) throw new Error("offline");
    },
    unregister: async (input) => {
      calls.push(["unregister", input.token]);
    },
  };
  const queue = [...tokens];
  const sync = createPushSync({
    storage,
    readDevice: async () => {
      const next = queue.length > 1 ? queue.shift() : queue[0];
      if (next instanceof Error) throw next;
      return { token: next, registration: (locale) => ({ platform: "android", token: next, locale }) };
    },
    clearTray: async () => {
      trayCleared += 1;
    },
  });
  const target = (userId, permission = "granted") => ({ userId, language: "pl", permission });
  return {
    api,
    calls,
    gate,
    release: () => release?.(),
    storage,
    sync,
    target,
    trayCleared: () => trayCleared,
  };
}

test("one launch is counted per app process, however often the screen mounts", async () => {
  const { sync, storage } = syncHarness();
  await sync.load();
  await sync.load();
  assert.equal((await sync.load()).launches, 1);
  assert.equal(JSON.parse(storage.values.get(PUSH_STATE_STORE)).launches, 1);
});

test("nothing is registered without an explicit yes", async () => {
  const { api, calls, sync, target } = syncHarness();
  assert.equal(await sync.setTarget(target("u1"), api), "");
  assert.deepEqual(calls, []);
});

test("opt-in registers, logout unregisters and clears the tray", async () => {
  const { api, calls, sync, target, trayCleared } = syncHarness();
  await sync.setTarget(target("u1"), api);
  await sync.decide("u1", true, target("u1"), api);
  assert.deepEqual(sync.getState().registeredToken, { value: "ExponentPushToken[t1]", userId: "u1" });

  await sync.setTarget(target(""), api);
  assert.deepEqual(calls, [
    ["register", "ExponentPushToken[t1]", "pl"],
    ["unregister", "ExponentPushToken[t1]"],
  ]);
  assert.equal(sync.getState().registeredToken, null);
  assert.equal(trayCleared(), 1);
});

test("another account on the same phone is not registered without its own yes", async () => {
  const { api, calls, sync, target, trayCleared } = syncHarness();
  await sync.decide("u1", true, target("u1"), api);
  await sync.setTarget(target("u2"), api);
  assert.deepEqual(calls.at(-1), ["unregister", "ExponentPushToken[t1]"]);
  assert.equal(sync.getState().registeredToken, null);
  assert.equal(trayCleared(), 1);
});

test("turning push off during a slow register still ends unregistered", async () => {
  const { api, calls, gate, release, sync, target } = syncHarness();
  await sync.setTarget(target("u1"), api);
  gate.hold = true;
  const enabling = sync.decide("u1", true, target("u1"), api);
  const disabling = sync.decide("u1", false, target("u1"), api);
  await new Promise((resolve) => setTimeout(resolve, 0));
  gate.hold = false;
  release();
  await Promise.all([enabling, disabling]);
  assert.deepEqual(calls, [
    ["register", "ExponentPushToken[t1]", "pl"],
    ["unregister", "ExponentPushToken[t1]"],
  ]);
  assert.equal(sync.getState().registeredToken, null);
  assert.equal(sync.getState().users.u1.enabled, false);
});

test("a revoked system permission unregisters the device", async () => {
  const { api, calls, sync, target } = syncHarness();
  await sync.decide("u1", true, target("u1"), api);
  await sync.setTarget(target("u1", "denied"), api);
  assert.deepEqual(calls.at(-1), ["unregister", "ExponentPushToken[t1]"]);
});

test("a new device token replaces the old one on the server", async () => {
  const { api, calls, sync, target } = syncHarness({
    tokens: ["ExponentPushToken[old]", "ExponentPushToken[new]"],
  });
  await sync.decide("u1", true, target("u1"), api);
  await sync.setTarget(target("u1"), api);
  assert.deepEqual(calls, [
    ["register", "ExponentPushToken[old]", "pl"],
    ["unregister", "ExponentPushToken[old]"],
    ["register", "ExponentPushToken[new]", "pl"],
  ]);
  assert.equal(sync.getState().registeredToken.value, "ExponentPushToken[new]");
});

test("token and server failures are reported and nothing is recorded", async () => {
  const noToken = syncHarness({ tokens: [new Error("no play services")] });
  assert.equal(await noToken.sync.decide("u1", true, noToken.target("u1"), noToken.api), "unavailable");
  assert.deepEqual(noToken.calls, []);

  const offline = syncHarness({ failRegister: true });
  assert.equal(await offline.sync.decide("u1", true, offline.target("u1"), offline.api), "failed");
  assert.equal(offline.sync.getState().registeredToken, null);
});

test("a user switch while the token is read never registers for the new session", async () => {
  const calls = [];
  let releaseToken;
  const api = {
    register: async (input) => calls.push(["register", input.token]),
    unregister: async (input) => calls.push(["unregister", input.token]),
  };
  const sync = createPushSync({
    storage: memoryStorage(),
    readDevice: () =>
      new Promise((resolve) => {
        releaseToken = () =>
          resolve({ token: "ExponentPushToken[a]", registration: (locale) => ({ platform: "android", token: "ExponentPushToken[a]", locale }) });
      }),
    clearTray: async () => undefined,
  });
  const target = (userId) => ({ userId, language: "pl", permission: "granted" });
  await sync.load();
  const enabling = sync.decide("u1", true, target("u1"), api);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const switching = sync.setTarget(target("u2"), api);
  releaseToken();
  await Promise.all([enabling, switching]);
  assert.deepEqual(calls, [], "u1's device was not registered under u2's session");
  assert.equal(sync.getState().registeredToken, null);
});

test("a hanging token read times out instead of blocking logout", async () => {
  const calls = [];
  const api = {
    register: async (input) => calls.push(["register", input.token]),
    unregister: async (input) => calls.push(["unregister", input.token]),
  };
  const sync = createPushSync({
    storage: memoryStorage(),
    readDevice: () => new Promise(() => undefined),
    clearTray: async () => undefined,
    tokenTimeoutMs: 20,
  });
  const result = await sync.decide("u1", true, { userId: "u1", language: "pl", permission: "granted" }, api);
  assert.equal(result, "unavailable");
  assert.equal(await sync.setTarget({ userId: "", language: "pl", permission: "granted" }, api), "");
  assert.deepEqual(calls, []);
});

test("on web, a choice made in another tab wins over a stale tab", async () => {
  const storage = memoryStorage();
  const calls = [];
  const api = {
    register: async (input) => calls.push(["register", input.endpoint]),
    unregister: async (input) => calls.push(["unregister", input.token]),
  };
  const tab = () =>
    createPushSync({
      storage,
      reloadBeforeEachTask: true,
      readDevice: async () => ({
        token: "https://fcm.googleapis.com/x",
        registration: (locale) => ({
          platform: "web",
          endpoint: "https://fcm.googleapis.com/x",
          keys: { p256dh: "p", auth: "a" },
          locale,
        }),
      }),
      clearTray: async () => undefined,
    });
  const target = { userId: "u1", language: "pl", permission: "granted" };
  const first = tab();
  const second = tab();
  await first.decide("u1", true, target, api);
  await second.setTarget(target, api);
  await first.decide("u1", false, target, api);
  calls.length = 0;

  await second.setTarget({ ...target, language: "en" }, api);

  assert.deepEqual(calls, [], "the stale tab does not register again");
  assert.equal(second.getState().users.u1.enabled, false);
});

test("on web, storage that cannot be written never flips push off silently", async () => {
  const calls = [];
  const api = {
    register: async (input) => calls.push(["register", input.endpoint]),
    unregister: async (input) => calls.push(["unregister", input.token]),
  };
  const sync = createPushSync({
    storage: {
      getItem: async () => null,
      setItem: async () => {
        throw new Error("quota");
      },
    },
    reloadBeforeEachTask: true,
    readDevice: async () => ({
      token: "https://fcm.googleapis.com/x",
      registration: (locale) => ({
        platform: "web",
        endpoint: "https://fcm.googleapis.com/x",
        keys: { p256dh: "p", auth: "a" },
        locale,
      }),
    }),
    clearTray: async () => undefined,
  });
  const target = { userId: "u1", language: "pl", permission: "granted" };
  await sync.decide("u1", true, target, api);
  await sync.setTarget({ ...target, language: "en" }, api);

  assert.equal(sync.getState().users.u1.enabled, true);
  assert.equal(sync.getState().registeredToken.value, "https://fcm.googleapis.com/x");
  await sync.decide("u1", false, target, api);
  assert.deepEqual(calls.at(-1), ["unregister", "https://fcm.googleapis.com/x"], "turning off still works");
});

test("operator push taps open the matching inbox tab and nothing else does", () => {
  assert.equal(operatorTabFromPushData({ path: "/admin/reports", notificationId: "n1" }), "reports");
  assert.equal(operatorTabFromPushData({ path: "/admin/feedback" }), "feedback");
  assert.equal(operatorTabFromPath("/admin/reports"), "reports");
  assert.equal(operatorTabFromPath("/admin/automated"), "automated");
  for (const data of [
    null,
    "/admin/reports",
    {},
    { path: "/spots/abc" },
    { path: "/admin/reports/../x" },
    { path: "/admin/" },
    { path: "constructor" },
    { path: "__proto__" },
    { path: 5 },
  ]) {
    assert.equal(operatorTabFromPushData(data), null, JSON.stringify(data));
  }
  assert.equal(spotIdFromPushData({ path: "/admin/reports" }), null);
});

test("an operator alert opens its queue in the operator panel", () => {
  assert.equal(operatorPanelLink("reports"), "https://admin.be-spotted.org/#inbox/reports");
  assert.equal(operatorPanelLink("automated"), "https://admin.be-spotted.org/#inbox/automated");
});
