import assert from "node:assert/strict";
import test from "node:test";

import {
  REACTIONS_COPY,
  myReaction,
  reactionChips,
  reactionsSupported,
  toggledReactions,
} from "../src/features/messages/messageReactions.ts";

const copy = REACTIONS_COPY.en;

test("one reaction per person: the same emoji takes it off, another replaces it", () => {
  const start = [{ userId: "bob", emoji: "heart" }];
  const added = toggledReactions(start, "ala", "fire");
  assert.deepEqual(added, [
    { userId: "bob", emoji: "heart" },
    { userId: "ala", emoji: "fire" },
  ]);
  assert.deepEqual(toggledReactions(added, "ala", "laugh"), [
    { userId: "bob", emoji: "heart" },
    { userId: "ala", emoji: "laugh" },
  ]);
  assert.deepEqual(toggledReactions(added, "ala", "fire"), start);
});

test("chips put the same emoji together and name who chose it", () => {
  const same = reactionChips(
    [
      { userId: "bob", emoji: "heart" },
      { userId: "ala", emoji: "heart" },
    ],
    "ala",
    "Bob",
    copy,
  );
  assert.equal(same.length, 1);
  assert.equal(same[0].count, 2);
  assert.equal(same[0].mine, true);
  assert.match(same[0].label, /^Bob and You: heart\. Tap to remove/);

  const different = reactionChips(
    [
      { userId: "bob", emoji: "wow" },
      { userId: "ala", emoji: "sad" },
      { userId: "ala", emoji: "unknown" },
    ],
    "ala",
    "Bob",
    copy,
  );
  assert.deepEqual(
    different.map((chip) => [chip.emoji, chip.count, chip.mine, chip.label]),
    [
      ["wow", 1, false, "Bob: wow"],
      ["sad", 1, true, "You: sad. Tap to remove your reaction."],
    ],
  );
});

test("an old server without reactions turns the feature off", () => {
  const plain = { id: "m", conversationId: "c", senderId: "bob", body: "Hej", createdAt: "2026-11-15T10:00:00Z" };
  assert.equal(reactionsSupported([plain]), false);
  assert.equal(reactionsSupported([{ ...plain, reactions: [] }]), true);
  assert.equal(myReaction(plain, "ala"), null);
  assert.equal(myReaction({ ...plain, reactions: [{ userId: "ala", emoji: "fire" }] }, "ala"), "fire");
});
