import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// G05 (device test 2): every pan ended with a 130 to 200 ms stall on the UI
// thread. The rest of a pan must not render the whole screen, nor the map
// layer when nothing changed, and must ask the map as little as possible.
test("G05: the map's center is read when needed, never kept in state", () => {
  const state = read("src/features/map/screen/useMapScreenState.ts");
  assert.match(state, /const centerRef = useRef<\[number, number\]>\(INITIAL_CENTER\);/);
  assert.match(state, /const center = useCallback\(\(\): \[number, number\] => centerRef\.current, \[\]\);/);
  assert.doesNotMatch(state, /useState<\[number, number\]>\(INITIAL_CENTER\)/);
  for (const path of ["src/features/map/location/useMapLocation.ts", "src/features/map/location/useCurrentLocation.ts"]) {
    assert.match(read(path), /center: MapCenter;/, path);
  }
  assert.match(read("src/features/map/location/useCurrentLocation.ts"), /centers: \[readMapCenter\(center\)\]/);
});

test("G05: the same tile places over the same tiles keep the state", () => {
  const places = read("src/features/map/view/useTilePlaces.ts");
  assert.match(places, /if \(!all && sameArea\(current\.loaded\.area, area\)\) return current;/);
});

test("G05: the notes ask the map once per rest, for pins and squares together", () => {
  const markers = read("src/features/map/view/useSpotMapMarkers.ts");
  assert.equal(markers.match(/queryRenderedFeatures\(/g)?.length, 1);
  assert.match(markers, /queryRenderedFeatures\(\{ layers: \[\.\.\.SPOT_PIN_LAYERS, SPOT_HUB_LAYER\] \}\)/);
});
