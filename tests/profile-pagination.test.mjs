import assert from "node:assert/strict";
import test from "node:test";

import {
  createProfilePaginationState,
  cursorForProfilePage,
  mergeProfilePage,
} from "../src/features/profile/profilePagination.ts";

test("profile cursors use timestamps for spots and IDs for relations", () => {
  assert.equal(
    cursorForProfilePage("spots", [
      { id: "spot-1", createdAt: "2026-07-11T10:00:00.000Z" },
      { id: "spot-2", createdAt: "2026-07-10T10:00:00.000Z" },
    ]),
    "2026-07-10T10:00:00.000Z",
  );
  assert.equal(
    cursorForProfilePage("friends", [{ id: "user-a" }, { id: "user-b" }]),
    "user-b",
  );
});

test("profile pages deduplicate IDs while retaining updated values", () => {
  assert.deepEqual(
    mergeProfilePage(
      [
        { id: "a", value: 1 },
        { id: "b", value: 1 },
      ],
      [
        { id: "b", value: 2 },
        { id: "c", value: 3 },
      ],
    ),
    [
      { id: "a", value: 1 },
      { id: "b", value: 2 },
      { id: "c", value: 3 },
    ],
  );
});

test("each profile tab starts with independent pagination state", () => {
  const state = createProfilePaginationState();
  state.spots.hasMore = false;
  assert.equal(state.friends.hasMore, true);
  assert.equal(state.following.hasMore, true);
});
