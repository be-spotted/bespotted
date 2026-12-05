import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { SPOT_GROUP_COPY, SPOT_GROUP_SORTS, sortSpotGroup } = await import("../src/features/map/spotGroups.ts");

const now = new Date(2026, 10, 6, 12, 0).getTime();
const at = (day, hour) => new Date(2026, 10, day, hour).toISOString();
const spot = (id, fields = {}) => ({
  id,
  createdAt: at(6, 6),
  isMeetup: false,
  meetupAt: null,
  likesCount: 0,
  repliesCount: 0,
  ...fields,
});

const old = spot("old", { createdAt: at(4, 9) });
const fresh = spot("fresh", { createdAt: at(6, 11) });
const liked = spot("liked", { createdAt: at(5, 9), likesCount: 3 });
const talked = spot("talked", { createdAt: at(3, 9), repliesCount: 2 });
const party = spot("party", { createdAt: at(2, 9), isMeetup: true, meetupAt: at(26, 22) });
const all = [old, fresh, liked, talked, party];
const ids = (sort) => sortSpotGroup(all, sort, now).map((item) => item.id);

test("upcoming puts coming meetups first, then the newest posts", () => {
  assert.deepEqual(ids("upcoming"), ["party", "fresh", "liked", "old", "talked"]);
});

test("newest ignores meetup dates", () => {
  assert.deepEqual(ids("newest"), ["fresh", "liked", "old", "talked", "party"]);
});

test("popular weighs replies over likes, then newest first", () => {
  assert.deepEqual(ids("popular"), ["talked", "liked", "fresh", "old", "party"]);
});

test("sorting never changes the list it was given", () => {
  const input = [...all];
  sortSpotGroup(input, "newest", now);
  assert.deepEqual(input, all);
});

test("a thousand posts sort without trouble", () => {
  const many = Array.from({ length: 1500 }, (_, index) =>
    spot(`s${index}`, { createdAt: new Date(now - index * 60_000).toISOString(), likesCount: index % 7 }),
  );
  for (const sort of SPOT_GROUP_SORTS) assert.equal(sortSpotGroup(many, sort, now).length, 1500);
});

test("every sort has a label in both languages", () => {
  for (const language of ["pl", "en"]) {
    for (const sort of SPOT_GROUP_SORTS) assert.ok(SPOT_GROUP_COPY[language][sort]);
  }
});
