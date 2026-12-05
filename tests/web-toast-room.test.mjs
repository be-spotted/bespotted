import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");

// docs/UI_GUIDELINES.md "Dialogs and toasts": a toast never sits on text or a
// control. Over the phone list the bottom fade grows under it; wide, it keeps
// 24px from "+" and locate (fab stack: panel + 20px, 56px wide).
test("a toast has its own room over the phone list and beside the wide map buttons", () => {
  const layout = read("../webapp/src/styles/layout.css");
  assert.match(
    layout,
    /\.map-screen:not\(\.wide\):has\(\.toast\) \.feed-frame:not\(\.docked\):not\(\.map-state\) \.feed-sheet::after \{\s*height: calc\(184px/,
  );
  assert.match(layout, /\.map-screen\.wide \.map-fab-stack \{ bottom: 36px; right: calc\(var\(--shell-map-panel\) \+ 20px\); \}/);
  assert.match(layout, /\.map-screen\.wide \.toast-host \{\s*bottom: 36px;\s*right: calc\(var\(--shell-map-panel\) \+ 100px\);/);
});
