import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  },
};
const { readGuestHubs, writeGuestHubs } = await import(
  new URL("../webapp/src/features/map/guestHubsCache.ts", import.meta.url).href
);

const hub = { id: "topic:nauka", kind: "topic", title: "#nauka", subtitle: "", icon: "", postsCount: 3, activePeopleCount: 1, repliesCount: 0, likesCount: 0 };

test("a returning guest gets the topics from last time", () => {
  writeGuestHubs([hub], 1_000);
  assert.deepEqual(readGuestHubs(2_000), [hub]);
});

test("topics older than a day are not used", () => {
  writeGuestHubs([hub], 0);
  assert.deepEqual(readGuestHubs(24 * 60 * 60 * 1000 + 1), []);
});

test("an empty answer clears the stored topics, a broken store reads as none", () => {
  writeGuestHubs([hub], 0);
  writeGuestHubs([], 0);
  assert.equal(store.size, 0);
  store.set("bespotted.guestHubs.v1", "{not json");
  assert.deepEqual(readGuestHubs(0), []);
});
