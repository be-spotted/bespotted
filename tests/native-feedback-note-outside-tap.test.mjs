import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const note = readFileSync(new URL("../src/features/moderation/FeedbackNote.tsx", import.meta.url), "utf8");

test("a tap beside the note puts the keyboard away, and closes the note only while it is empty", () => {
  assert.match(note, /\{empty \|\| focused \? \(\s*<Pressable/);
  assert.match(note, /if \(empty\) \{\s*ctx\.closeFeedback\(\);\s*return;\s*\}\s*field\.current\?\.blur\(\);\s*void KeyboardController\.dismiss\(\);/);
});

test("the keyboard goes down natively when the note closes with the field focused", () => {
  assert.match(note, /if \(stillFocused\.current\) void KeyboardController\.dismiss\(\);/);
});
