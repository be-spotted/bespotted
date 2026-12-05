import assert from "node:assert/strict";
import test from "node:test";

import {
  demoSavedIds,
  patchById,
  toggledCount,
  withSavedState,
} from "../src/features/map/feed/spotReactions.ts";

test("toggledCount adds when inactive, subtracts when active, never below zero", () => {
  assert.equal(toggledCount(2, false), 3);
  assert.equal(toggledCount(2, true), 1);
  assert.equal(toggledCount(0, true), 0);
  assert.equal(toggledCount(undefined, undefined), 1);
});

test("patchById changes only the matching item", () => {
  const items = [
    { id: "a", liked: false },
    { id: "b", liked: false },
  ];
  assert.deepEqual(patchById(items, "b", { liked: true }), [
    { id: "a", liked: false },
    { id: "b", liked: true },
  ]);
});

test("withSavedState removes on unsave, prepends new, updates existing in place", () => {
  const list = [{ id: "a", saved: true, savesCount: 1 }];
  const current = (id) => () => ({ id, saved: false, savesCount: 0 });
  assert.deepEqual(withSavedState(list, "a", false, 0, current("a")), []);
  assert.deepEqual(
    withSavedState(list, "b", true, 4, current("b")).map((item) => item.id),
    ["b", "a"],
  );
  assert.deepEqual(withSavedState(list, "a", true, 9, current("a")), [
    { id: "a", saved: true, savesCount: 9 },
  ]);
});

test("demoSavedIds adds or removes the toggled id on top of saved spots", () => {
  const spots = [
    { id: "a", saved: true },
    { id: "b", saved: false },
  ];
  assert.deepEqual([...demoSavedIds(spots, "b", true)].sort(), ["a", "b"]);
  assert.deepEqual([...demoSavedIds(spots, "a", false)], []);
});
