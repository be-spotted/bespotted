import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/location-hook/loader.mjs", import.meta.url);

const { createRoot } = await import("./support/location-hook/react.mjs");
const { useMapPress } = await import("../src/features/map/spotDetail/useMapPress.ts");
const { hubLabelMarkerId, onOpenPin, tappedOverlay } = await import("../src/features/map/view/overlayHits.ts");
const { screenPointOf } = await import("../src/features/map/spotNotePlacement.ts");
const { viewCenterOf } = await import("../src/features/map/view/viewCenter.ts");

const file = (path) => new URL(`../${path}`, import.meta.url);
const read = (path) => readFileSync(file(path), "utf8");

const camera = { center: [17.06, 51.11], zoom: 15, bearing: 0 };
const size = { width: 393, height: 873 };
const pwr = { id: "pwr", latitude: 51.109, longitude: 17.062, spots: [], place: { name: "PWR" } };
const spot = { id: "a", latitude: 51.112, longitude: 17.055, caption: "" };
const tap = (point, more = {}) =>
  tappedOverlay({ point, markerId: undefined, groups: [pwr], notes: [], offsets: new Map(), openPin: null, camera, size, ...more });

test("H01: MapLibre RN already sends the tap in dp, so the map uses it as it comes", () => {
  const native = read("node_modules/@maplibre/maplibre-react-native/android/src/main/java/org/maplibre/reactnative/components/mapview/MLRNMapView.kt");
  assert.match(native, /screenPoint\.x \/= this\.displayDensity\s+screenPoint\.y \/= this\.displayDensity\s+if \(hits\.isNotEmpty\(\)\)/);
  assert.match(native, /PointF\(screenPoint\.x \/ displayDensity, screenPoint\.y \/ displayDensity\)\s+hitMarker\.markerView\.onPress/);
  assert.equal(existsSync(file("src/features/map/view/mapPressPoint.ts")), false);
  assert.doesNotMatch(read("src/features/map/view/MapLayerSection.tsx"), /PixelRatio/);
});

test("H01: a tap on a place's name finds the place, also by the map's own answer", () => {
  const { x, y } = screenPointOf([pwr.longitude, pwr.latitude], camera, size);
  assert.equal(tap([x, y - 63]).group, pwr);
  assert.equal(tap([x / 2.75, (y - 63) / 2.75]), null);
  assert.equal(tap([1, 1], { markerId: hubLabelMarkerId("pwr") }).group, pwr);
  assert.equal(tap([1, 1], { markerId: "open-spot-pin" }), null);
});

test("H02: the grown pin takes a tap on its disk and tail, not beside it", () => {
  const coordinate = [spot.longitude, spot.latitude];
  const { x, y } = screenPointOf(coordinate, camera, size);
  const on = (dx, dy) => onOpenPin(coordinate, [0, 0], [x + dx, y + dy], camera, size);
  assert.equal(on(0, -42), true);
  assert.equal(on(0, -10), true);
  // A pin beside its tail (three posts on one spot) is not the grown one.
  assert.equal(on(24, 0), false);
  assert.equal(on(0, -91), false);
  assert.equal(tap([x, y - 42], { openPin: spot }).openPin, spot);
});

const run = async (event, features = []) => {
  const calls = [];
  const queried = [];
  const root = createRoot(() =>
    useMapPress({
      bottomUiInset: 0,
      camera: { current: null },
      composer: false,
      editingSpot: null,
      mapZoomRef: { current: 16 },
      windowHeight: 800,
      distanceFromCoordinateKm: () => 0.1,
      fullScreenOpen: false,
      language: "pl",
      placing: false,
      map: { current: { queryRenderedFeatures: async ([from, to]) => (queried.push(to[0] - from[0]), features) } },
      setDraftCoordinate() {},
      setDraftPlaceName() {},
      setSnack() {},
      spotsWithMetrics: [spot],
    }),
  );
  root.render();
  const markers = {
    press: () => (calls.push("press"), true),
    pressNear: () => (calls.push("near"), true),
    selectSpot: () => calls.push("select"),
    hiddenSpotIds: new Set(),
  };
  await root.out.handleMapPress({ nativeEvent: { point: [100, 100], lngLat: [17, 51], ...event }, markers });
  root.unmount();
  return { calls, queried };
};

test("H02: a tap that is not on a pin never opens a post", async () => {
  const pin = { properties: { spotId: "a" } };
  assert.deepEqual(await run({}), { calls: ["select"], queried: [96] });
  assert.deepEqual(await run({}, [pin]), { calls: ["near"], queried: [96] });
  assert.deepEqual(await run({ id: "spot-note-a" }, [pin]), { calls: ["press"], queried: [36] });
});

test("H02: a near tap goes to the selecting half of the pin tap", () => {
  const press = read("src/features/map/spotDetail/useMapPress.ts");
  assert.doesNotMatch(press, /openSpotDetail/);
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /pressNear: \(feature: Feature\) => pressFeature\(feature, true\),\s+selectSpot: selectPin,/);
  assert.match(read("src/features/map/view/useLevelPress.ts"), /\(near \? selectSpot : openSpot\)\(action\.spot\);/);
  assert.match(read("src/features/map/view/usePinTap.ts"), /feedCardId === spot\.id\) return false;\s+requestFeedCard\(spot\.id\);/);
});

test("the map's center is the middle of the view, whatever padding the last move left", () => {
  const [longitude, latitude] = viewCenterOf([17, 51, 17.2, 51.2], [0, 0]);
  assert.ok(Math.abs(longitude - 17.1) < 1e-9);
  const top = screenPointOf([17.1, 51.2], { center: [longitude, latitude], zoom: 12, bearing: 0 }, size).y;
  const bottom = screenPointOf([17.1, 51], { center: [longitude, latitude], zoom: 12, bearing: 0 }, size).y;
  assert.ok(Math.abs(top + bottom - size.height) < 0.01);
  assert.deepEqual(viewCenterOf([NaN, 0, 1, 1], [17, 51]), [17, 51]);
  assert.match(read("src/features/map/view/MapLayerSection.tsx"), /mapView\.settled\(\{ center, zoom, bearing, pitch, bounds: box \}/);
});
