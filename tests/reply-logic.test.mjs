import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  REPLY_MAX_LENGTH,
  replyDraftAfterSend,
  replyLikeToggle,
  replyParentId,
  withEditedReply,
  withRepliesCountDelta,
  withReplyLike,
} from "../src/features/map/replies/replyLogic.ts";

test("replyParentId flattens threads to the top reply", () => {
  assert.equal(replyParentId(null), null);
  assert.equal(replyParentId({ id: "a", parentReplyId: null }), "a");
  assert.equal(replyParentId({ id: "b", parentReplyId: "a" }), "a");
});

test("replyLikeToggle flips the like and never goes below zero", () => {
  assert.deepEqual(replyLikeToggle({ liked: false, likesCount: 2 }), {
    previousLiked: false,
    previousCount: 2,
    optimisticLiked: true,
    optimisticCount: 3,
  });
  assert.deepEqual(replyLikeToggle({ liked: true, likesCount: 0 }), {
    previousLiked: true,
    previousCount: 0,
    optimisticLiked: false,
    optimisticCount: 0,
  });
  assert.equal(replyLikeToggle({}).optimisticCount, 1);
});

test("withReplyLike changes only the matching reply", () => {
  const replies = [
    { id: "a", liked: false, likesCount: 0 },
    { id: "b", liked: false, likesCount: 0 },
  ];
  assert.deepEqual(withReplyLike(replies, "b", true, 1), [
    { id: "a", liked: false, likesCount: 0 },
    { id: "b", liked: true, likesCount: 1 },
  ]);
});

test("withEditedReply swaps the text of one reply and keeps its place", () => {
  const replies = [
    { id: "a", body: "pierwszy", likesCount: 2 },
    { id: "b", body: "drugi", likesCount: 0 },
  ];
  assert.deepEqual(
    withEditedReply(replies, { id: "a", body: "poprawiony", editedAt: "2026-11-12T10:00:00Z" }),
    [
      { id: "a", body: "poprawiony", likesCount: 2, editedAt: "2026-11-12T10:00:00Z" },
      { id: "b", body: "drugi", likesCount: 0 },
    ],
  );
  assert.deepEqual(withEditedReply(replies, { id: "gone", body: "x" }), replies);
});

test("withRepliesCountDelta adds to a missing or existing count", () => {
  assert.equal(withRepliesCountDelta({}, 1).repliesCount, 1);
  assert.equal(withRepliesCountDelta({ repliesCount: 4 }, 0).repliesCount, 4);
});

test("replyDraftAfterSend clears only the text that was sent", () => {
  assert.equal(replyDraftAfterSend("hej ", "hej"), "");
  assert.equal(replyDraftAfterSend("inny szkic", "hej"), "inny szkic");
  assert.equal(replyDraftAfterSend("", "hej"), "");
});

test("a reply sent before a spot switch still clears its draft and counts on its spot", () => {
  const hook = readFileSync(
    new URL("../src/features/map/replies/useReplies.ts", import.meta.url),
    "utf8",
  );
  const send = hook.slice(hook.indexOf("const sendReplyOnce"), hook.indexOf("const sendReply = "));
  assert.doesNotMatch(send, /if \(!isReplySpotActive\(replySpot\.id\)\) return;/);
  assert.match(send, /setReplyBody\(\(current\) => replyDraftAfterSend\(current, body\)\)/);
  const bump = send.indexOf("withRepliesCountDelta(s, countDelta)");
  const activeCheck = send.indexOf("isReplySpotActive(replySpot.id)");
  assert.ok(bump > 0 && activeCheck > bump);
  const open = hook.slice(hook.indexOf("const openReplies"), hook.indexOf("const replyGuard"));
  assert.match(
    open,
    /if \(draftSpotIdRef\.current !== spot\.id\) \{\s*setReplyBody\(""\);\s*resetReplyEdit\(\);/,
  );
});

test("both reply inputs cap the body at the backend limit", () => {
  assert.equal(REPLY_MAX_LENGTH, 280);
  const web = readFileSync(
    new URL("../webapp/src/features/spots/InlineReplies.tsx", import.meta.url),
    "utf8",
  );
  assert.match(web, /withinLimit\(next, replyBody, REPLY_MAX_LENGTH\)/);
});
