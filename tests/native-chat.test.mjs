import assert from "node:assert/strict";
import test from "node:test";

import { DOUBLE_TAP_MS, nextTap } from "../src/features/messages/bubbleTaps.ts";
import { chatPalette, mixColor } from "../src/features/messages/chatColors.ts";
import { REACTIONS_COPY, reactionChips, toggledReactions } from "../src/features/messages/messageReactions.ts";
import { reactionMenuPlacement } from "../src/features/messages/reactionMenuPlacement.ts";
import { colors } from "../src/ui/tokens/webTokens.ts";

const copy = REACTIONS_COPY.en;

test("mixColor is CSS color-mix in srgb", () => {
  assert.equal(mixColor("#ffffff", "#000000", 0.5), "#808080");
  assert.equal(mixColor("#b39fef", "#13131b", 0), "#13131b");
  assert.equal(mixColor("#b39fef", "#13131b", 1), "#b39fef");
  assert.equal(mixColor("rgba(0,0,0,1)", "#13131b", 0.5), "#13131b");
});

test("your own bubble and pill take the accent tint in every theme", () => {
  for (const name of ["oled", "dark", "light"]) {
    const palette = chatPalette(colors[name]);
    assert.notEqual(palette.myBubble, palette.theirBubble);
    assert.notEqual(palette.myReaction, palette.reaction);
    assert.equal(palette.theirBubble, colors[name].surfaceRaised);
  }
});

test("a second tap close by within the window is a double tap, a third starts over", () => {
  const first = nextTap(null, { at: 0, x: 10, y: 10 });
  assert.equal(first.double, false);
  const second = nextTap(first.remember, { at: DOUBLE_TAP_MS - 1, x: 20, y: 20 });
  assert.equal(second.double, true);
  assert.equal(second.remember, null);
  assert.equal(nextTap(second.remember, { at: DOUBLE_TAP_MS, x: 20, y: 20 }).double, false);
});

test("a slow or far second tap is not a double tap", () => {
  const first = nextTap(null, { at: 0, x: 10, y: 10 }).remember;
  assert.equal(nextTap(first, { at: DOUBLE_TAP_MS, x: 10, y: 10 }).double, false);
  assert.equal(nextTap(first, { at: 100, x: 200, y: 10 }).double, false);
});

test("the reaction menu sits above the bubble on its side, else under it, inside the screen", () => {
  const screen = { width: 390, height: 844 };
  const menu = { width: 306, height: 56 };
  const bubble = { x: 150, y: 400, width: 220, height: 60 };
  assert.deepEqual(reactionMenuPlacement(bubble, menu, screen, true), { top: 338, left: 64 });
  assert.deepEqual(reactionMenuPlacement(bubble, menu, screen, false), { top: 338, left: 76 });
  const atTop = { x: 16, y: 20, width: 120, height: 40 };
  assert.deepEqual(reactionMenuPlacement(atTop, menu, screen, false), { top: 66, left: 16 });
  const low = { x: 16, y: 30, width: 120, height: 800 };
  assert.equal(reactionMenuPlacement(low, menu, screen, false).top, screen.height - menu.height - 8);
});

test("tapping your own pill takes it off; picking another emoji moves your one reaction", () => {
  let reactions = [{ userId: "bob", emoji: "fire" }];
  reactions = toggledReactions(reactions, "ala", "heart");
  let chips = reactionChips(reactions, "ala", "Bob", copy);
  assert.deepEqual(chips.map((chip) => [chip.emoji, chip.count, chip.mine]), [
    ["fire", 1, false],
    ["heart", 1, true],
  ]);
  reactions = toggledReactions(reactions, "ala", "fire");
  chips = reactionChips(reactions, "ala", "Bob", copy);
  assert.deepEqual(chips.map((chip) => [chip.emoji, chip.count, chip.mine]), [["fire", 2, true]]);
  const mine = chips.find((chip) => chip.mine);
  reactions = toggledReactions(reactions, "ala", mine.emoji);
  assert.deepEqual(reactions, [{ userId: "bob", emoji: "fire" }]);
});
