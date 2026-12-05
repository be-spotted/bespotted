import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { createBespottedApiClient } = await import("../src/lib/api/client.ts");
const { ApiRequestError } = await import("../src/lib/api/ApiRequestError.ts");
const { LONG_REQUEST_TIMEOUT_MS, READ_TIMEOUT_MS, WRITE_TIMEOUT_MS } = await import(
  "../src/lib/api/request.ts"
);

const settle = () => new Promise((resolve) => setImmediate(resolve));

const abortError = () => {
  const error = new Error("The operation was aborted.");
  error.name = "AbortError";
  return error;
};

// Behaves like fetch: hangs until the signal aborts, then rejects.
const hangingFetch = (calls) => async (url, init) => {
  calls.push({ url, init });
  return new Promise((_, reject) => {
    if (init.signal.aborted) reject(abortError());
    init.signal.addEventListener("abort", () => reject(abortError()));
  });
};

const client = (fetchImpl) =>
  createBespottedApiClient({
    baseUrl: "https://api.test",
    refreshOnUnauthorized: true,
    getToken: async () => "jwt",
    fetchImpl,
  });

async function pendingAfter(t, promise, ms) {
  let settled = false;
  promise.then(
    () => (settled = true),
    () => (settled = true),
  );
  await settle();
  t.mock.timers.tick(ms);
  await settle();
  return !settled;
}

const isTimeout = (error) => {
  assert.ok(error instanceof ApiRequestError);
  assert.equal(error.code, "timeout");
  assert.equal(error.status, 0);
  assert.equal(error.retryable, true);
  assert.equal(error.message, "Serwer nie odpowiada. Spróbuj ponownie za chwilę.");
  assert.notEqual(error.name, "AbortError");
  return true;
};

test("a hanging read fails with a typed Polish timeout error", { timeout: 5_000 }, async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls = [];
  const request = client(hangingFetch(calls)).spots.get("spot-1");
  assert.equal(await pendingAfter(t, request, READ_TIMEOUT_MS - 1), true);
  t.mock.timers.tick(1);
  await assert.rejects(request, isTimeout);
  assert.equal(calls.length, 1);
});

test("writes wait longer than reads because the server may be moderating", { timeout: 5_000 }, async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const request = client(hangingFetch([])).users.updateMe({ bio: "x" });
  assert.equal(await pendingAfter(t, request, READ_TIMEOUT_MS), true);
  t.mock.timers.tick(WRITE_TIMEOUT_MS - READ_TIMEOUT_MS);
  await assert.rejects(request, isTimeout);
});

test("media uploads, the data export and account deletion get the long limit", { timeout: 5_000 }, async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const api = client(hangingFetch([]));
  const requests = [
    api.spots.create(new FormData()),
    api.users.uploadMedia("avatar", new FormData()),
    api.users.exportMe(),
    api.users.deleteMe(),
  ];
  for (const request of requests) {
    assert.equal(await pendingAfter(t, request, WRITE_TIMEOUT_MS), true);
  }
  t.mock.timers.tick(LONG_REQUEST_TIMEOUT_MS - WRITE_TIMEOUT_MS * requests.length);
  for (const request of requests) await assert.rejects(request, isTimeout);
});

test("a caller abort stays an AbortError so callers can ignore it", { timeout: 5_000 }, async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const controller = new AbortController();
  const request = client(hangingFetch([])).users.search("ala", 6, {
    signal: controller.signal,
  });
  await settle();
  controller.abort();
  await assert.rejects(request, (error) => {
    assert.equal(error.name, "AbortError");
    assert.ok(!(error instanceof ApiRequestError));
    return true;
  });
});

test("an already aborted caller signal never reaches the network", async () => {
  const controller = new AbortController();
  controller.abort();
  const calls = [];
  await assert.rejects(
    client(hangingFetch(calls)).spots.get("spot-1", { signal: controller.signal }),
    (error) => error.name === "AbortError",
  );
  assert.equal(calls[0].init.signal.aborted, true);
});

test("a network failure becomes a typed Polish error", async () => {
  const api = client(async () => {
    throw new TypeError("Network request failed");
  });
  await assert.rejects(api.spots.get("spot-1"), (error) => {
    assert.ok(error instanceof ApiRequestError);
    assert.equal(error.code, "network_error");
    assert.equal(error.retryable, true);
    assert.equal(error.message, "Brak połączenia. Sprawdź internet i spróbuj ponownie.");
    return true;
  });
});

test("a fast response clears the timer and keeps headers", { timeout: 5_000 }, async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls = [];
  const api = client(async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ id: "spot-1" }), { status: 200 });
  });
  assert.deepEqual(await api.spots.get("spot-1"), { id: "spot-1" });
  assert.equal(calls[0].init.headers.Authorization, "Bearer jwt");
  t.mock.timers.tick(READ_TIMEOUT_MS * 2);
  assert.equal(calls[0].init.signal.aborted, false);
});
