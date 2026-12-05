import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Pixel 9a, Android 17, 2026-12-02: a tall dialog (the rules step for a new
// account) reached under the status bar, and with the keyboard up
// KeyboardAvoidingView lifted it too far: the map showed between card and
// keyboard and the buttons were cut off.
test("a dialog stays below the status bar and sits on the keyboard", () => {
  const dialog = readFileSync(new URL("../src/ui/overlays/Dialog.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(dialog, /ImeKeyboardAvoidingView/);
  assert.match(dialog, /useReanimatedKeyboardAnimation/);
  assert.match(dialog, /paddingBottom: \(wide \? space\[4\] : 0\) - height\.value/);
  assert.match(dialog, /paddingTop: insets\.top \+/);
});
