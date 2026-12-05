import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");

// docs/UI_GUIDELINES.md "Map language": the map's labels and pins follow the
// map's tone (the Map setting), not the app theme.
test("map labels, the sources button and pins take the map's tone", () => {
  const handle = read("../webapp/src/features/map/mapHandle.ts");
  assert.match(handle, /markMapTone\(provider\.dark\);\s*setStyle\(quietBasemap/);
  assert.match(handle, /markMapTone\(selection\.tone !== "light"\);\s*setStyle\(offlineMapStyle/);
  const tokens = read("../webapp/src/styles/tokens.css");
  assert.match(tokens, /html\[data-map-tone="light"\] \{\s*--bs-map-label: var\(--bs-map-label-light\);\s*--bs-on-map-label: var\(--bs-on-map-label-light\);\s*--bs-map-label-line: var\(--bs-map-label-line-light\);/);
  assert.match(read("../webapp/src/styles/shell.css"), /html:not\(\[data-map-tone="light"\]\) \.map-screen \.maplibregl-ctrl-attrib-button \{ filter: invert\(1\); \}/);
  assert.match(read("../webapp/src/features/map/spotPinImages.ts"), /dataset\.mapTone === "light" \? LIGHT_DISK/);
});
