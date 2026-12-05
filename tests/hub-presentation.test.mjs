import assert from "node:assert/strict";
import test from "node:test";

import { FOLLOWING_CHIP_ID, feedChips } from "../src/features/map/hubPresentation.ts";

const hub = (id, kind = id) => ({ id, kind, title: id, subtitle: "", postsCount: 1 });
const hubs = [hub("nearby"), hub("meetups"), hub("topic:kawa", "topic")];
const t = { followingFeed: "Following", followingFeedSubtitle: "" };
const chips = (activeHubId, feedFollowingOnly, readOnlyGuest = false) =>
  feedChips(hubs, { activeHubId, feedFollowingOnly, readOnlyGuest, t });
const active = (list) => list.filter((chip) => chip.active).map((chip) => chip.id);

test("the chips are nearby, events and following, without topics", () => {
  assert.deepEqual(chips("nearby", false).map((chip) => chip.id), ["nearby", "meetups", FOLLOWING_CHIP_ID]);
  assert.equal(chips("nearby", false).at(-1).postsCount, null);
});

test("exactly one chip is selected", () => {
  assert.deepEqual(active(chips("nearby", false)), ["nearby"]);
  assert.deepEqual(active(chips("meetups", false)), ["meetups"]);
  assert.deepEqual(active(chips("nearby", true)), [FOLLOWING_CHIP_ID]);
  assert.deepEqual(active(chips("meetups", true)), [FOLLOWING_CHIP_ID]);
});

test("a read-only guest has no following chip", () => {
  assert.deepEqual(chips("nearby", true, true).map((chip) => chip.id), ["nearby", "meetups"]);
  assert.deepEqual(active(chips("nearby", true, true)), ["nearby"]);
});
