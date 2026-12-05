import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// The owner, 2026-12-02: Polish labels stuck out of buttons while posting and
// editing. Busy labels stay short, and a label that still does not fit is cut.
test("busy composer labels are short and a button cuts a label that does not fit", () => {
  const copy = read("src/features/spots/spotComposerCopy.ts");
  assert.match(copy, /checkingAndPublishing: "Publikujemy…"/);
  assert.match(copy, /savingChanges: "Zapisujemy…"/);
  assert.match(read("src/features/spots/schedule.ts"), /submitting: "Planujemy…"/);
  const button = read("src/ui/controls/Button.tsx");
  assert.match(button, /gap: space\[2\], flexShrink: 1, minWidth: 0/);
  assert.match(button, /color: look\.text, flexShrink: 1/);
  for (const sheet of ["src/features/map/view/ComposerSheet.tsx", "webapp/src/features/spots/ComposerSheet.tsx"]) {
    assert.match(read(sheet), /editingSpot\s*\?\s*copy\.savingChanges/, sheet);
  }
});
