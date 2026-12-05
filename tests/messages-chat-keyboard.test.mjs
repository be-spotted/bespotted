import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("leaving a chat hides the keyboard natively when the field had focus", () => {
  const input = read("src/features/messages/ChatInput.tsx");
  assert.match(input, /useLayoutEffect\(\s*\(\) => \(\) => \{\s*if \(focusedRef\.current\) void KeyboardController\.dismiss\(\);/);
  assert.match(input, /onFocus=\{\(\) => \{\s*focusedRef\.current = true;/);
  assert.match(input, /onBlur=\{\(\) => \{\s*focusedRef\.current = false;/);
});
