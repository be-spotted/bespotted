import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { levelFeatures, levelFeatureOf, spreadOfPins } = await import("../src/features/map/view/levelFeatures.ts");
const { levelPressAction, CITY_FLY_MS } = await import("../src/features/map/view/levelPress.ts");
const { fitPoints, GROUP_OPEN_MAX_ZOOM } = await import("../src/features/map/groupCamera.ts");
const { GROUP_ZOOM_MAX } = await import("../src/features/map/groupTap.ts");
const { groupOpenZoom, levelStartZoom, MAP_LEVELS } = await import("../src/features/map/mapLevels.ts");
const { spotLayout } = await import("../src/features/map/spotLayout.ts");

const SCALE = { minZoom: 5.85, cityZoom: 10.36 };
const SIZE = { width: 390, height: 600 };
const created = new Date(Date.now() - 60_000).toISOString();
const expires = new Date(Date.now() + 86_400_000).toISOString();
const spot = (id, latitude, longitude) => ({
  id,
  latitude,
  longitude,
  authorName: `Author ${id}`,
  caption: "Hello",
  createdAt: created,
  expiresAt: expires,
  repliesCount: 0,
});
const spots = [
  spot("c1", 51.11, 17.03),
  spot("c2", 51.112, 17.036),
  spot("c3", 51.106, 17.025),
  spot("c4", 51.1105, 17.0405),
  spot("p1", 51.1301, 17.0601),
  spot("p2", 51.13015, 17.06015),
  spot("h1", 51.1075, 17.0605),
  spot("h2", 51.1077, 17.0608),
];
const campus = { id: "pwr", kind: "custom", name: "PWR", sourceName: null, latitude: 51.1076, longitude: 17.0606, radiusMeters: 300 };
const cities = { reachKm: 150, cities: [{ name: "Wrocław", latitude: 51.11, longitude: 17.03, count: 40 }] };
const layouts = new Map(
  MAP_LEVELS.map(({ level }) => [
    level,
    spotLayout({ level, spots, places: [], overrides: [campus], scale: SCALE, cities: level === "country" ? cities : null }),
  ]),
);
const spreads = new Map([...layouts].map(([level, layout]) => [level, spreadOfPins(layout.pins)]));
const data = { type: "FeatureCollection", features: MAP_LEVELS.flatMap(({ level }) => levelFeatures(level, layouts.get(level), spreads.get(level), "pl")) };
const featuresOf = (level) => data.features.filter((feature) => feature.properties.level === level);
const view = (level, zoom) => ({ layouts, level, size: SIZE, zoom });

test("every level is in the one source, each feature tagged with its level", () => {
  for (const [level, layout] of layouts) {
    const features = featuresOf(level);
    assert.equal(features.filter((feature) => feature.properties.kind === "pin").length, layout.pins.length);
    assert.equal(features.filter((feature) => feature.properties.kind !== "pin").length, layout.groups.length);
  }
  const ids = data.features.map((feature) => feature.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("a named place and a city are hubs with a name, other squares are groups", () => {
  const [city] = featuresOf("country");
  assert.equal(city.properties.kind, "hub");
  assert.equal(city.properties.count, "40");
  const hubs = featuresOf("hubs").filter((feature) => feature.properties.kind === "hub");
  assert.deepEqual(hubs.map((feature) => feature.properties.groupId), ["place:custom:pwr"]);
  assert.ok(featuresOf("areas").some((feature) => feature.properties.kind === "group"));
  assert.equal(featuresOf("spots").every((feature) => feature.properties.kind === "pin"), true);
});

test("a pin keeps the sprite look of the app's pins", () => {
  const pin = featuresOf("spots").find((feature) => feature.properties.spotId === "c1");
  assert.match(pin.properties.pinImage, /^spot-pin-post-initial-\d+$/);
  assert.equal(pin.properties.pinText, "A");
  assert.equal(levelFeatureOf(pin).kind, "pin");
  assert.equal(levelFeatureOf({ properties: { kind: "pin", level: "nowhere" } }), null);
  assert.equal(levelFeatureOf({ properties: { cluster_id: 3 } }), null);
});

test("a tap on a pin opens its post, only at the level on screen", () => {
  const pin = featuresOf("spots").find((feature) => feature.properties.spotId === "c1");
  assert.equal(levelPressAction(pin, view("spots", 16.5)).spot.id, "c1");
  assert.equal(levelPressAction(pin, view("hubs", 14.5)), null);
});

test("a square without a name zooms in until it splits, never past the spots level", () => {
  const group = featuresOf("areas").find((feature) => feature.properties.kind === "group");
  const action = levelPressAction(group, view("areas", 11));
  assert.equal(action.kind, "zoom");
  assert.ok(action.move.target.zoom > 11);
  assert.ok(action.move.target.zoom <= GROUP_ZOOM_MAX);
  assert.equal(action.move.easing, "ease");
});

test("a named place opens its list and lands where its posts stand apart", () => {
  const hub = featuresOf("hubs").find((feature) => feature.properties.groupId === "place:custom:pwr");
  const action = levelPressAction(hub, view("hubs", 14.2));
  assert.equal(action.kind, "group");
  assert.equal(action.group.place.name, "PWR");
  assert.ok(action.move.target.zoom >= levelStartZoom("inner"));
  assert.ok(action.move.target.zoom <= GROUP_OPEN_MAX_ZOOM);
});

test("a city's square flies into the city at the areas level", () => {
  const [city] = featuresOf("country");
  const action = levelPressAction(city, view("country", 7));
  assert.equal(action.kind, "city");
  assert.equal(action.city.name, "Wrocław");
  assert.deepEqual(action.move.target.center, [17.03, 51.11]);
  assert.equal(action.move.target.zoom, groupOpenZoom("country"));
  assert.equal(action.move.duration, CITY_FLY_MS);
  assert.equal(action.move.easing, "fly");
});

test("fitting points matches the web camera math", () => {
  const fit = fitPoints([spot("a", 51.1, 17.0), spot("b", 51.12, 17.04)], { width: 1000, height: 1000 }, 0);
  const expected = Math.log2(1000 / ((0.04 / 360) * 512));
  assert.ok(Math.abs(fit.zoom - expected) < 0.2);
  assert.ok(Math.abs(fit.center[0] - 17.02) < 1e-9);
  assert.ok(Math.abs(fit.center[1] - 51.11) < 0.001);
  assert.equal(fitPoints([], SIZE), null);
});

test("the native map wires levels, hubs and taps the web way", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /onRegionIsChanging=\{followCamera\}/);
  assert.match(layer, /levels\.onCamera\(\{ zoom, box: viewBoxOf\(box\) \}\)/);
  assert.match(layer, /minZoom=\{country\?\.minZoom\}/);
  assert.match(layer, /<PlaceHubLabels\s+camera=\{rest\}\s+controls=\{controls\}\s+size=\{mapSize\}\s+groups=\{labelGroups\}/);
  const levels = read("src/features/map/view/useMapMarkerLevels.ts");
  assert.match(levels, /countryView\.setShown\(country\)/);
  assert.match(levels, /usePlaceHubOverrides\(api\)/);
  const labels = read("src/features/map/view/PlaceHubLabels.tsx");
  assert.match(labels, /mapLabelLook\(light\)/);
  assert.match(read("src/features/map/view/mapLabelLook.ts"), /surface: mapColors\.mapLabel,/);
  assert.match(read("src/features/map/view/hubLabelPlacement.ts"), /HUB_LABEL_MAX_WIDTH = 150/);
  const notes = read("src/features/map/view/useSpotOverlays.tsx");
  assert.match(notes, /notesShown: level === "spots"/);
});
