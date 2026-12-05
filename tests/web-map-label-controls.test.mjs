import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");

// docs/UI_GUIDELINES.md "Map language": a place name never sits under a
// control that floats over the map, and never shows without its square.
test("place names fade under every floating map control and off the map", () => {
  const inset = read("../webapp/src/features/map/hubLabelInset.ts");
  for (const control of [".maplibregl-ctrl", ".search-surface", ".category-chips > *", ".top-action-button", ".map-fab-stack > *", ".map-primary-fab"]) {
    assert.ok(inset.includes(control), `${control} is a floating control`);
  }
  assert.match(inset, /classList\.toggle\("is-under-control", offMap \|\|/);
  assert.match(read("../webapp/src/styles/mapPreviews.css"), /\.place-hub\.is-under-control \.place-hub-note,\s*\.place-hub\.is-under-control \.spot-note-tail \{ opacity: 0; \}/);
});
