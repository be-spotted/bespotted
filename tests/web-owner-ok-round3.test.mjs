import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { quietBasemap } = await import("../src/features/map/quietBasemap.ts");
const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");

test("base map names of shops and food step back at campus zoom, the university stays", async () => {
  const style = { layers: [{ id: "poi_r1", type: "symbol", "source-layer": "poi", paint: {} }] };
  const [poi] = quietBasemap(style).layers;
  const opacity = poi.paint["text-opacity"];
  assert.equal(opacity[0], "step", "zoom must be the top-level step");
  const spec = await import("../node_modules/@maplibre/maplibre-gl-style-spec/dist/index.mjs");
  const parsed = spec.expression.createPropertyExpression(opacity, spec.latest.paint_symbol["text-opacity"]);
  assert.equal(parsed.result, "success", JSON.stringify(parsed.value));
  assert.ok(JSON.stringify(opacity).includes('"college"'), "the university keeps full strength");
  assert.ok(JSON.stringify(opacity).includes('"fast_food"'));
  assert.deepEqual(poi.paint["icon-opacity"], opacity);
});

test("a profile without a cover has no cover box, and a stub waits for the server's copy", () => {
  const sheet = read("../webapp/src/features/profile/ProfileSheet.tsx");
  assert.match(sheet, /\{profile\.partial \? \(/);
  assert.match(sheet, /\{hasCover \? \(\s*<div className="profile-cover">/);
  assert.match(read("../src/features/profile/useProfileContent.ts"), /\.\.\.\(mine \|\| demo \? \{\} : \{ partial: true \}\)/);
});

test("a tablet panel reads in one 600px column, and row photos fill the column", () => {
  assert.match(read("../webapp/src/styles/sheets.css"), /@media \(min-width: 640px\) and \(max-width: 899px\)[\s\S]*padding-inline: calc\(\(100% - 600px\) \/ 2\)/);
  const spots = read("../webapp/src/styles/spots.css");
  assert.match(spots, /img\.feed-image \{[^}]*width: 100%;[^}]*max-height: 300px;[^}]*object-fit: cover;/);
});
