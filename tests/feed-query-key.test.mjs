import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { feedListParams, feedQuery, feedQueryKey } = await import("../src/features/map/feed/feedQueryKey.ts");

const base = {
  activeHubId: "nearby",
  area: null,
  currentUserId: "user_1",
  feedFollowingOnly: false,
  hideOfficialPosts: false,
  position: [17.06171, 51.10789],
  readOnlyGuest: false,
};

test("a member's nearby feed is keyed by account, list, rounded place, radius and filter", () => {
  assert.equal(feedQueryKey(base), "user_1:nearby:17.062,51.108:default:all");
});

test("guests share one audience whatever the user id, and never ask for following", () => {
  assert.equal(feedQueryKey({ ...base, readOnlyGuest: true }), "guest:nearby:17.062,51.108:default:all");
  assert.equal(feedQueryKey({ ...base, readOnlyGuest: true, feedFollowingOnly: true }), "guest:nearby:17.062,51.108:default:all");
});

test("a missing user id falls back to member, an empty one stays empty", () => {
  assert.equal(feedQueryKey({ ...base, currentUserId: undefined }), "member:nearby:17.062,51.108:default:all");
  assert.equal(feedQueryKey({ ...base, currentUserId: null }), "member:nearby:17.062,51.108:default:all");
  assert.equal(feedQueryKey({ ...base, currentUserId: "" }), ":nearby:17.062,51.108:default:all");
});

test("an area replaces the position and adds its radius", () => {
  const area = { center: [16.9, 51.2], radiusKm: 3.5 };
  assert.equal(feedQueryKey({ ...base, area }), "user_1:nearby:16.900,51.200:3.5:all");
  assert.equal(feedQuery({ ...base, area }).base, "user_1:nearby:all");
});

test("following replaces the hub; no position means the place the map opens on", () => {
  assert.equal(
    feedQueryKey({ ...base, activeHubId: "topic:food", position: null, feedFollowingOnly: true, hideOfficialPosts: true }),
    "user_1:following:17.062,51.108:default:no-official",
  );
  assert.equal(feedQueryKey({ ...base, activeHubId: "topic:food" }), "user_1:topic:food:17.062,51.108:default:all");
});

test("list params keep the order the API has always been asked with", () => {
  const area = { center: [16.9, 51.2], radiusKm: 3 };
  const input = { ...base, area, activeHubId: "meetups", feedFollowingOnly: true, hideOfficialPosts: true };
  const params = feedListParams(feedQuery(input), input);
  assert.deepEqual(Object.keys(params), ["lat", "lng", "radiusKm", "followingOnly", "hideOfficial", "meetupOnly"]);
  assert.deepEqual(feedListParams(feedQuery(base), base), { lat: 51.10789, lng: 17.06171 });
});
