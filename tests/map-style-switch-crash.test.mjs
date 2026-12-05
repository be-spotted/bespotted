import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { mapStyleKeyOf, withStyleVersion } = await import("../src/features/map/mapStyleFallback.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// G01 (device test 2): a theme or language switch crashed in MapLibre's
// Style.removeLayer. On a style swap MapLibre RN re-adds only sources, so a
// layer that is unmounted after the swap removes a freed native layer.
test("G01: every style the map gets has its own key, the same style keeps it", () => {
  const pending = { mapStyle: null, source: "primary", version: 0 };
  const url = withStyleVersion(pending, { mapStyle: "https://tiles/style.json", source: "primary" });
  const tuned = withStyleVersion(url, { mapStyle: { version: 8, layers: [] }, source: "primary" });
  const sameAgain = withStyleVersion(tuned, { mapStyle: tuned.mapStyle, source: "primary" });
  const keys = [pending, url, tuned, sameAgain].map(mapStyleKeyOf);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(mapStyleKeyOf(tuned), mapStyleKeyOf({ ...tuned }));
});

test("G01: a mounted map never gets a new style; settings change the key only with the style", () => {
  const style = read("src/features/map/useResolvedMapStyle.ts");
  assert.match(style, /const mapStyleKey = mapStyleKeyOf\(state\);/);
  assert.doesNotMatch(style, /mapStyleKey = `[^`]*(tone|language|provider)/);
  // Every style goes through showStyle, which numbers it.
  assert.equal(style.match(/setState\(/g)?.length, 1);
  assert.match(style, /setState\(\(previous\) => withStyleVersion\(previous, next\)\)/);

  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /<MapLayerView key=\{mapStyleKey\} ctx=\{ctx\} mapStyle=\{mapStyle\}/);
  assert.equal(layer.match(/mapStyle=\{mapStyle\}/g)?.length, 2);
  // The one layer mounted beside the sources reads the base map's own tiles,
  // so it may only come and go with the style.
  assert.match(layer, /const hasPlaceTiles = typeof mapStyle === "string" \|\| !!mapStyle\.sources\?\.\[PLACE_SOURCE\];/);
  assert.match(layer, /\{hasPlaceTiles \? <TilePlaceProbe \/> : null\}/);
});
