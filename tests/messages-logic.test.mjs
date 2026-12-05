import assert from "node:assert/strict";
import test from "node:test";

import {
  badgeCount,
  chatMode,
  mergeMessages,
  olderCursor,
  personOf,
  previewText,
  withNewestPage,
} from "../src/features/messages/messageLogic.ts";

const message = (id, createdAt, body = id) => ({
  id,
  conversationId: "c",
  senderId: "ala",
  body,
  createdAt,
});

const conversation = (state, overrides = {}) => ({
  id: "c",
  state,
  otherUserId: "bob",
  otherHandle: "bob",
  otherDisplayName: "Bob",
  otherAvatarUrl: null,
  lastMessageSenderId: "bob",
  lastMessageBody: "Hej",
  lastMessageAt: "2026-11-13T10:00:00Z",
  unreadCount: 0,
  ...overrides,
});

test("mergeMessages keeps one row per id, oldest first, and the later list wins", () => {
  const older = [message("a", "2026-11-13T10:00:00Z"), message("b", "2026-11-13T10:01:00Z", "old")];
  const newest = [message("c", "2026-11-13T10:02:00Z"), message("b", "2026-11-13T10:01:00Z", "new")];
  assert.deepEqual(
    mergeMessages(older, newest).map((item) => `${item.id}:${item.body}`),
    ["a:a", "b:new", "c:c"],
  );
  const sameTime = [message("z", "2026-11-13T10:00:00Z"), message("y", "2026-11-13T10:00:00Z")];
  assert.deepEqual(mergeMessages(sameTime).map((item) => item.id), ["y", "z"]);
});

test("olderCursor names the oldest loaded message", () => {
  assert.equal(olderCursor([]), null);
  assert.deepEqual(
    olderCursor([message("a", "2026-11-13T10:00:00Z"), message("b", "2026-11-13T10:01:00Z")]),
    { before: "2026-11-13T10:00:00Z", beforeId: "a" },
  );
});

test("the badge counts unread conversations and waiting requests", () => {
  assert.equal(badgeCount(undefined), 0);
  assert.equal(badgeCount({ unread: 2, requests: 1 }), 3);
});

test("chatMode decides what the bottom of a chat offers", () => {
  assert.equal(chatMode(undefined), null);
  assert.equal(chatMode({ conversation: null, canMessage: true }), "first");
  assert.equal(chatMode({ conversation: null, canMessage: false }), "closed");
  assert.equal(chatMode({ conversation: conversation("accepted"), canMessage: true }), "open");
  assert.equal(chatMode({ conversation: conversation("pending"), canMessage: false }), "pending");
  assert.equal(chatMode({ conversation: conversation("request"), canMessage: true }), "request");
});

test("a conversation row names the other person and marks the viewer's own last message", () => {
  assert.deepEqual(personOf(conversation("accepted")), {
    userId: "bob",
    displayName: "Bob",
    handle: "bob",
    avatarUrl: null,
  });
  assert.equal(previewText(conversation("accepted"), "ala", "Ty"), "Hej");
  assert.equal(
    previewText(conversation("accepted", { lastMessageSenderId: "ala" }), "ala", "Ty"),
    "Ty: Hej",
  );
});

test("a polled newest page keeps the top of a long chat and drops what was deleted", () => {
  const at = (minute) => `2026-11-13T10:${String(minute).padStart(2, "0")}:00Z`;
  const shown = [1, 2, 3, 4].map((n) => message(`m${n}`, at(n)));
  // The page moved on by one message and no longer holds m2, which is older than it.
  const page = [message("m3", at(3)), message("m5", at(5))];
  assert.deepEqual(
    withNewestPage(shown, page, 2).map((item) => item.id),
    ["m1", "m2", "m3", "m5"],
  );
  // A page that is not full is the whole conversation.
  assert.deepEqual(
    withNewestPage(shown, [message("m4", at(4))], 2).map((item) => item.id),
    ["m4"],
  );
  assert.deepEqual(withNewestPage(shown, [], 2), []);
  // A full page that does not continue what is shown replaces it: more than a
  // page arrived in between, and keeping the old top would hide that hole.
  const far = [message("m8", at(8)), message("m9", at(9))];
  assert.deepEqual(
    withNewestPage(shown, far, 2).map((item) => item.id),
    ["m8", "m9"],
  );
});
