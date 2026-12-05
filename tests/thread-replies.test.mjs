import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { threadReplies } = await import("../src/features/map/feed/threadReplies.ts");

const reply = (id, parentReplyId = null, createdAt = "2026-11-03T10:00:00.000Z") => ({
  id,
  spotId: "s",
  parentReplyId,
  authorId: "a",
  authorName: "A",
  body: id,
  createdAt,
});

test("children follow their root with depth 1", () => {
  const out = threadReplies([reply("r1"), reply("c1", "r1"), reply("r2")]);
  assert.deepEqual(out.map((r) => [r.id, r.depth]).sort(), [["c1", 1], ["r1", 0], ["r2", 0]]);
  assert.equal(out[out.findIndex((r) => r.id === "r1") + 1].id, "c1");
});

test("a reply whose parent is missing becomes a root", () => {
  const out = threadReplies([reply("orphan", "gone")]);
  assert.deepEqual(out.map((r) => [r.id, r.depth]), [["orphan", 0]]);
});

test("no replies give an empty thread", () => {
  assert.deepEqual(threadReplies([]), []);
});
