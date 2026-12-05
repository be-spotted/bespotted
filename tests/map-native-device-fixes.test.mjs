import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { mapView } = await import("../src/features/map/view/mapViewStore.ts");
const { overlayAt, hubLabelBox, noteBox } = await import("../src/features/map/view/overlayHits.ts");
const { screenPointOf } = await import("../src/features/map/spotNotePlacement.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const rest = (zoom = 14) => ({ center: [17.03, 51.11], zoom, bearing: 0, pitch: 0, bounds: [17, 51.09, 17.06, 51.13] });

test("F01: the map never swaps its style under itself; a new style starts the map over where it was", () => {
  const style = read("src/features/map/useResolvedMapStyle.ts");
  assert.match(style, /if \(!shown\) show\(fresh\);/);
  assert.match(style, /const mapStyleKey = mapStyleKeyOf\(state\);/);
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /<MapLayerView key=\{mapStyleKey\}/);
  assert.match(layer, /const current = mapView\.getCamera\(\);/);
});

test("F05: a place or post picked in search lets the feed follow, for a while only", async () => {
  mapView.reset();
  const events = [];
  const stop = mapView.subscribe((event) => events.push(event));
  mapView.followNextMove();
  mapView.settled(rest(), false);
  assert.deepEqual(events, ["preview"]);
  const realNow = Date.now;
  try {
    mapView.followNextMove();
    Date.now = () => realNow() + 5000;
    mapView.settled(rest(), false);
  } finally {
    Date.now = realNow;
  }
  assert.deepEqual(events, ["preview"]);
  stop();
  assert.match(read("src/features/map/useShowPlaceOnMap.ts"), /if \(!placing\) mapView\.followNextMove\(\);/);
  // A hub or a post picked in search leaves the feed where it is, as on the web (device test 3, H04).
  assert.doesNotMatch(read("src/features/map/search/useMapSearchSelection.ts"), /followNextMove/);
  assert.doesNotMatch(read("webapp/src/features/map/controller/useSearchSelection.ts"), /feedFollowsNextMoveRef/);
});

test("F08, F20: names and notes take no touch; a tap on one is found from the map's tap", () => {
  const camera = { center: [17.03, 51.11], zoom: 14, bearing: 0 };
  const size = { width: 390, height: 700 };
  const at = [17.04, 51.115];
  const label = hubLabelBox("PWR", at, 0, 60);
  const note = noteBox("note", [17.02, 51.105], [0, 0], 0, "kawa?");
  const { x, y } = screenPointOf(at, camera, size);
  assert.equal(overlayAt([label, note], [x, y - 50], camera, size), "PWR");
  assert.equal(overlayAt([label, note], [x, y + 40], camera, size), null);
  for (const path of ["src/features/map/view/PlaceHubLabels.tsx", "src/features/map/view/SpotNoteMarker.tsx"]) {
    const source = read(path);
    assert.match(source, /pointerEvents="none"/, path);
    assert.doesNotMatch(source, /onPress=\{(placing|hidden) \?/, path);
    assert.match(source, /onAccessibilityAction=/, path);
  }
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /if \(hit\?\.group\) return pressGroup\(hit\.group\);/);
  assert.match(layer, /const spot = hit\?\.openPin \?\? hit\?\.note;\s+if \(spot\) return pressPin\(spot\);/);
});

test("F11: the person's position is drawn by map layers, with no view left in a corner", () => {
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /<UserLocationLayers position=\{ctx\.userPosition\} \/>/);
  assert.doesNotMatch(layer, /<UserLocation /);
  assert.doesNotMatch(read("src/features/map/view/MapPlacementMarkers.tsx"), /current-user-location/);
});

test("F15: the country level merges its cities at the map's real farthest zoom", () => {
  const levels = read("src/features/map/view/useMapMarkerLevels.ts");
  assert.match(levels, /minZoom: minZoom \?\? countryCamera\(/);
  assert.match(read("src/features/map/view/MapLayerSection.tsx"), /minZoom: country\?\.minZoom \?\? null,/);
});

test("F21: a camera frame checks the level only when the zoom moved or a pan went on", () => {
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /Math\.abs\(zoom - last\.zoom\) < LEVEL_ZOOM_STEP && now - last\.at < LEVEL_PAN_MS/);
});
