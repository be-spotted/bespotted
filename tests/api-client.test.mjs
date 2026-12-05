import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { createBespottedApiClient } = await import("../src/lib/api/client.ts");
const { ApiRequestError } = await import("../src/lib/api/ApiRequestError.ts");

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function harness({ tokens = ["jwt-1"], responses = [], refresh = true } = {}) {
  const calls = [];
  const tokenCalls = [];
  const queue = [...responses];
  const api = createBespottedApiClient({
    baseUrl: "https://api.test",
    refreshOnUnauthorized: refresh,
    getToken: async (skipCache) => {
      tokenCalls.push(skipCache === true);
      const next = tokens.length > 1 ? tokens.shift() : tokens[0];
      if (next instanceof Error) throw next;
      return next;
    },
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return queue.length ? queue.shift() : json([]);
    },
  });
  return { api, calls, tokenCalls };
}

test("guest reads use public paths and member reads use protected paths", async () => {
  const { api, calls } = harness({ tokens: [null] });
  await api.spots.list({ lat: 52.2, lng: 21, followingOnly: true, limit: 20 }, { guest: true });
  await api.spots.hubs({ limit: 14 });
  await api.spots.get("spot/1", { guest: true });
  await api.users.get("user-1");
  await api.users.search("ala ma", 6);
  await api.users.search("@ala", 6, { guest: true });
  assert.deepEqual(
    calls.map((call) => call.url),
    [
      "https://api.test/api/public/spots?lat=52.2&lng=21&followingOnly=true&limit=20",
      "https://api.test/api/hubs?limit=14",
      "https://api.test/api/public/spots/spot%2F1",
      "https://api.test/api/users/user-1",
      "https://api.test/api/users/search?q=ala+ma&limit=6",
      "https://api.test/api/public/users/search?q=%40ala&limit=6",
    ],
  );
  assert.equal(calls[0].init.headers.Authorization, undefined);
});

test("reply and profile pages match backend cursor semantics", async () => {
  const { api, calls } = harness();
  await api.spots.replies("spot/one", { cursor: null, limit: 40 });
  await api.spots.replies(
    "spot-one",
    { cursor: { createdAt: "2026-07-11T10:00:00+02:00", id: "root/b" }, limit: 40 },
    { guest: true },
  );
  await api.users.spotsPage("user/one", { cursor: "2026-07-11T10:00:00+02:00", limit: 20 });
  await api.users.peoplePage("user-one", "following", { cursor: "user/b", limit: 20 });
  await api.users.peoplePage("user-one", "friends", { cursor: null, limit: 20 });
  await api.users.spotsPage("user-one", { cursor: null, limit: 20 }, { guest: true });
  await api.users.peoplePage("user-one", "following", { cursor: null, limit: 20 }, { guest: true });
  assert.deepEqual(
    calls.map((call) => call.url.replace("https://api.test", "")),
    [
      "/api/spots/spot%2Fone/replies?limit=40",
      "/api/public/spots/spot-one/replies?limit=40&cursorAfter=2026-07-11T10%3A00%3A00%2B02%3A00&cursorId=root%2Fb",
      "/api/users/user%2Fone/spots?limit=20&cursorBefore=2026-07-11T10%3A00%3A00%2B02%3A00",
      "/api/users/user-one/following?limit=20&cursorAfter=user%2Fb",
      "/api/users/user-one/friends?limit=20",
      "/api/public/users/user-one/spots?limit=20",
      "/api/public/users/user-one/following?limit=20",
    ],
  );
});

test("mutations send the method and JSON body the backend expects", async () => {
  const { api, calls } = harness({
    responses: [json({ liked: true, likesCount: 3 }), json({ id: "r1" }), new Response(null, { status: 204 })],
  });
  assert.deepEqual(await api.spots.toggleLike("s1"), { liked: true, likesCount: 3 });
  await api.spots.createReply("s1", { body: "Hej", authorName: "Ala", parentReplyId: null });
  await api.users.setFollowing("u1", false);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].url, "https://api.test/api/spots/s1/like");
  assert.equal(calls[1].url, "https://api.test/api/spots/s1/replies");
  assert.equal(calls[1].init.headers["Content-Type"], "application/json");
  assert.equal(calls[1].init.headers.Authorization, "Bearer jwt-1");
  assert.deepEqual(JSON.parse(calls[1].init.body), {
    body: "Hej",
    authorName: "Ala",
    parentReplyId: null,
  });
  assert.equal(calls[2].url, "https://api.test/api/users/u1/follow");
  assert.equal(calls[2].init.method, "DELETE");
});

test("a 401 refreshes the token once and retries", async () => {
  const { api, calls, tokenCalls } = harness({
    tokens: ["stale", "fresh"],
    responses: [json({ error: "expired" }, 401), json({ isAdmin: true })],
  });
  assert.deepEqual(await api.admin.status(), { isAdmin: true });
  assert.deepEqual(tokenCalls, [false, true]);
  assert.deepEqual(
    calls.map((call) => call.init.headers.Authorization),
    ["Bearer stale", "Bearer fresh"],
  );
});

test("demo mode does not retry a 401 and surfaces the typed error", async () => {
  const { api, calls } = harness({
    tokens: [null],
    refresh: false,
    responses: [json({ error: "Zaloguj się", code: "unauthorized" }, 401)],
  });
  await assert.rejects(api.account.inbox(40), (error) => {
    assert.ok(error instanceof ApiRequestError);
    assert.equal(error.code, "unauthorized");
    return true;
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.test/api/inbox?limit=40&includeOperator=true&includeModeration=true&includeAccount=true&includeReplies=true&includeLikes=true&includeEventReminders=true");
});

test("a token getter that keeps failing becomes an unauthorized error", async () => {
  const { api, calls } = harness({ tokens: [new Error("offline")] });
  await assert.rejects(api.users.exportMe(), (error) => {
    assert.ok(error instanceof ApiRequestError);
    assert.equal(error.status, 401);
    return true;
  });
  assert.equal(calls.length, 0);
});

test("admin inbox falls back to an empty list for a non-array body", async () => {
  const { api, calls } = harness({ responses: [json({ items: [] })] });
  assert.deepEqual(await api.admin.inbox("reports"), []);
  assert.equal(calls[0].url, "https://api.test/api/admin/reports?limit=100");
});

test("spot views use public path for guests and protected path for signed-in users", async () => {
  const member = harness({ responses: [new Response(null, { status: 204 })] });
  await member.api.spots.recordViews({ impressions: ["s1"], opens: ["s2"] });
  assert.equal(member.calls[0].url, "https://api.test/api/spots/views");
  assert.equal(member.calls[0].init.method, "POST");
  assert.equal(member.calls[0].init.headers.Authorization, "Bearer jwt-1");
  assert.deepEqual(JSON.parse(member.calls[0].init.body), { impressions: ["s1"], opens: ["s2"] });

  const guest = harness({ tokens: [null], responses: [new Response(null, { status: 204 })] });
  await guest.api.spots.recordViews({ impressions: ["s3"] }, { guest: true });
  assert.equal(guest.calls[0].url, "https://api.test/api/public/spots/views");
  assert.equal(guest.calls[0].init.headers.Authorization, undefined);
  assert.deepEqual(JSON.parse(guest.calls[0].init.body), { impressions: ["s3"] });
});
