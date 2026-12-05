import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { featureIndexOf, groupTransitOf } = await import("../src/features/map/view/groupTransit.ts");
const { levelPressAction } = await import("../src/features/map/view/levelPress.ts");
const { loadedPlacesAt } = await import("../src/features/map/useDraftHubPlace.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const camera = { center: [17.03, 51.11], zoom: 15, bearing: 0 };
const size = { width: 400, height: 800 };
const pins = [
  { id: "a", latitude: 51.11, longitude: 17.03 },
  { id: "b", latitude: 51.11, longitude: 17.031 },
];
const square = { id: "free:a", kind: "free", place: null, latitude: 51.1103, longitude: 17.0303, spots: pins };
const layoutOf = (level, levelPins, groups = []) => ({ level, pins: levelPins, groups, groupOf: new Map() });
const grouped = { level: "areas", layout: layoutOf("areas", [], [square]), spread: undefined };
const apart = { level: "spots", layout: layoutOf("spots", pins), spread: undefined };
const featureOf = (level, kind, key, at) => ({
  type: "Feature",
  id: `${level}|${key}`,
  properties: kind === "pin" ? { level, kind, spotId: key } : { level, kind, groupId: key },
  geometry: { type: "Point", coordinates: [at.longitude, at.latitude] },
});

test("a tap on a split's copy opens the post it stands for, and one on the old square does nothing", () => {
  const features = featureIndexOf({
    type: "FeatureCollection",
    features: [featureOf("areas", "group", square.id, square), ...pins.map((pin) => featureOf("spots", "pin", pin.id, pin))],
  });
  const result = groupTransitOf({
    before: grouped,
    after: apart,
    features,
    camera,
    size,
    overlaid: new Set(),
    opacity: 1,
    durations: { move: 220, fade: 140 },
  });
  const view = { layouts: new Map([["areas", grouped.layout], ["spots", apart.layout]]), level: "spots", size, zoom: 16 };
  const copies = result.data.features;
  const pinCopy = copies.find((feature) => feature.properties.spotId === "a");
  assert.equal(levelPressAction(pinCopy, view).spot.id, "a");
  const oldSquare = copies.find((feature) => feature.properties.groupId === square.id);
  assert.equal(levelPressAction(oldSquare, view), null);
});

test("the copies take taps like the real markers", () => {
  const layers = read("src/features/map/view/GroupTransitLayers.tsx");
  assert.match(layers, /id="spot-transit" data=\{json\} hitbox=\{SPOT_HITBOX\} onPress=\{onPress\}/);
  const section = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(section, /features\?\.some\(\(feature\) => pressFeature\(feature\)\)\) event\.stopPropagation/);
  assert.match(section, /onPress=\{pressTransitSource\}/);
});

test("a copy of a pin drawn as its letter shows no picture, as the real pin", () => {
  const layers = read("src/features/map/view/GroupTransitLayers.tsx");
  assert.match(layers, /const PICTURED = \[isPin, \["has", "pinPicture"\]\]/);
  assert.match(layers, /const pictured = inLayer\(layer, \.\.\.PICTURED\);/);
  assert.match(read("src/features/map/view/useGroupTransit.ts"), /const features = useMemo\(\(\) => featureIndexOf\(data\), \[data\]\);/);
  assert.match(read("src/features/map/view/MapLayerSection.tsx"), /data: pinSource\.data,/);
});

test("the draft pin lets go of its dragged point when placing ends", () => {
  const markers = read("src/features/map/view/MapPlacementMarkers.tsx");
  assert.match(markers, /if \(!placing\) setHeld\(null\);\s*\}, \[placing\]\)/);
});

test("outside the loaded area the draft asks with one empty list, so its places stay cached", () => {
  const area = [17, 51, 17.1, 51.2];
  const places = [{ id: "rynek", name: "Rynek", latitude: 51.11, longitude: 17.03 }];
  const far = [18, 52];
  const first = loadedPlacesAt(far, { places, area });
  assert.deepEqual(first, []);
  assert.equal(loadedPlacesAt(far, { places: [...places], area }), first);
  assert.equal(loadedPlacesAt(far, { places, area: null }), first);
  assert.equal(loadedPlacesAt([17.03, 51.11], { places, area }), places);
});
