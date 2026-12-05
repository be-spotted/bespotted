import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (relative) => readFileSync(new URL(`../${relative}`, import.meta.url), "utf8");

// The place row is the same on every screen: pin, name, one locate button. On
// a phone the name moves the pin; the privacy line has no info button.
test("the composer place row has one locate button and the name moves the pin", () => {
  const row = read("webapp/src/features/spots/ComposerPlaceRow.tsx");
  assert.doesNotMatch(row, /mdiInformationOutline|privacyMore/);
  assert.equal((row.match(/<IconButton/g) ?? []).length, 1);
  assert.match(row, /className="composer-place-change"[\s\S]*?onClick=\{\(\) => ctx\.setComposerLevel\("peek"\)\}/);
  const stops = read("src/features/spots/composerSheetStops.ts");
  assert.match(stops, /const COMPOSER_PEEK_HEIGHT = 104;/);
});
