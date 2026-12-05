import assert from "node:assert/strict";
import test from "node:test";

import {
  createReplyPaginationState,
  cursorForReplyPage,
  hasMoreReplyRoots,
  mergeReplyPages,
  rootReplyCount,
} from "../src/features/spots/replyPagination.ts";

const reply = (id, createdAt, parentReplyId = null) => ({
  id,
  spotId: "spot-1",
  parentReplyId,
  authorId: "author",
  authorName: "Author",
  body: id,
  createdAt,
});

test("reply cursor uses the final root and ignores its children", () => {
  const page = [
    reply("root-a", "2026-07-11T08:00:00.000Z"),
    reply("child-a", "2026-07-11T08:01:00.000Z", "root-a"),
    reply("root-b", "2026-07-11T09:00:00.000Z"),
    reply("child-b", "2026-07-11T09:01:00.000Z", "root-b"),
  ];

  assert.deepEqual(cursorForReplyPage(page), {
    createdAt: "2026-07-11T09:00:00.000Z",
    id: "root-b",
  });
  assert.equal(rootReplyCount(page), 2);
});

test("reply page merge deduplicates IDs and retains new local rows", () => {
  const local = reply("local-new", "2026-07-11T12:00:00.000Z");
  const root = reply("root-a", "2026-07-11T08:00:00.000Z");
  assert.deepEqual(
    mergeReplyPages(
      [root, local],
      [{ ...root, likesCount: 4 }, reply("root-b", "2026-07-11T09:00:00.000Z")],
    ),
    [
      { ...root, likesCount: 4 },
      local,
      reply("root-b", "2026-07-11T09:00:00.000Z"),
    ],
  );
});

test("reply pagination can be reset without exposing another page", () => {
  assert.deepEqual(createReplyPaginationState(false), {
    cursor: null,
    hasMore: false,
  });
});

test("reply hasMore counts roots rather than all returned rows", () => {
  const fortyRootsWithChildren = Array.from({ length: 40 }, (_, index) => [
    reply(`root-${index}`, `2026-07-11T10:${String(index).padStart(2, "0")}:00.000Z`),
    reply(
      `child-${index}`,
      `2026-07-11T10:${String(index).padStart(2, "0")}:30.000Z`,
      `root-${index}`,
    ),
  ]).flat();
  assert.equal(hasMoreReplyRoots(fortyRootsWithChildren), true);
  assert.equal(hasMoreReplyRoots(fortyRootsWithChildren.slice(0, -2)), false);
});
