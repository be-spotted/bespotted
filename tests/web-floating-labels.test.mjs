import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { MAP_COPY } from "../src/features/map/mapCopy.ts";

// The phone's stale-list pill sits between the info button and the search and
// account buttons: about 140px on a 320px phone. Its status word is never cut
// (docs/UI_GUIDELINES.md, "Content and localization"), so the short labels
// stay short in every language and the retry is an icon there.
const MAX_FLOATING_LABEL = 11;

test("the floating stale labels fit the phone pill in every language", () => {
  for (const [language, copy] of Object.entries(MAP_COPY)) {
    for (const key of ["feedStaleShort", "feedStaleOfflineShort"]) {
      assert.ok(copy[key].length <= MAX_FLOATING_LABEL, `${language}.${key} "${copy[key]}" is too long for the pill`);
    }
  }
});

test("the floating stale pill never ellipsizes its status and shows the retry as an icon", () => {
  const css = readFileSync(new URL("../webapp/src/styles/feed.css", import.meta.url), "utf8");
  assert.match(css, /\.feed-stale-floating \.feed-stale-text \{[^}]*overflow: visible/);
  const note = readFileSync(new URL("../webapp/src/features/map/FeedStaleNote.tsx", import.meta.url), "utf8");
  assert.match(note, /short \? <MdiIcon path=\{mdiRefresh\}/);
});
