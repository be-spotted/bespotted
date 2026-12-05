import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// The owner, 2026-12-02: Publish jumped while the composer sheet was dragged
// between its middle and full stops; it stays on the bottom edge now.
test("Publish stays on the bottom edge while the composer sheet is dragged", () => {
  const frame = read("src/features/map/view/ComposerSheetFrame.tsx");
  assert.match(frame, /const extra = points\.full - points\.peek;/);
  assert.match(frame, /Math\.min\(extra, -Math\.min\(offset\.value, lowest\)\)/);
  assert.match(frame, /<ComposerFooterShift\.Provider value=\{footerShift\}>/);
  const footer = read("src/features/spots/ComposerFooter.tsx");
  assert.match(footer, /useContext\(ComposerFooterShift\)/);
  assert.match(footer, /translateY: shift\.value/);
});
