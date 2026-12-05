import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/location-hook/loader.mjs", import.meta.url);
const { cityLabelFilter, farCityLayers, quietBasemap } = await import("../src/features/map/quietBasemap.ts");
const { locateZoom } = await import("../src/features/map/location/useMapLocation.ts");
const { useLocateCamera } = await import("../src/features/map/view/useLocateCamera.ts");
const { createRoot } = await import("./support/location-hook/react.mjs");
const { mapPinLook } = await import("../src/features/map/view/mapPinLook.ts");
const { colors } = await import("../src/ui/tokens/webTokens.ts");
const spec = await import("../node_modules/@maplibre/maplibre-gl-style-spec/dist/index.mjs");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const CITY = ["all", ["match", ["geometry-type"], ["MultiPoint", "Point"], true, false], ["==", ["get", "class"], "city"]];
const style = {
  layers: [
    { id: "background", type: "background" },
    { id: "place_town", type: "symbol", source: "openmaptiles", "source-layer": "place" },
    { id: "place_city", type: "symbol", source: "openmaptiles", "source-layer": "place", maxzoom: 14, filter: CITY, layout: { "text-size": 14 }, paint: {} },
  ],
};
const quiet = quietBasemap(style, { cityNamesBeforeAreas: false });

test("I12: the app draws the far city names itself, faint and only before the areas level", () => {
  const [far, ...rest] = farCityLayers(quiet);
  assert.equal(rest.length, 0);
  assert.equal(quiet.layers[2].minzoom, 10);
  assert.equal(far.base, "place_city");
  assert.equal(far.source, "openmaptiles");
  assert.equal(far.maxzoom, 10);
  assert.deepEqual(far.filter, CITY);
  assert.deepEqual(far.layout, { "text-size": 14, "text-field": ["get", "name"] });
  assert.equal(far.paint["text-color"], "#8D91AA");
  const parsed = spec.expression.createPropertyExpression(far.paint["text-opacity"], spec.latest.paint_symbol["text-opacity"]);
  assert.equal(parsed.result, "success", JSON.stringify(parsed.value));
  const at = (rank) => parsed.value.evaluate({ zoom: 5 }, { type: "Point", properties: { rank } });
  assert.equal(at(2), 0.35);
  assert.equal(at(5), 0);
});

test("I12: a city with a square is not named behind it, a foreign city is", () => {
  const [far] = farCityLayers(quiet);
  const { filter } = spec.featureFilter(cityLabelFilter(far.filter, ["Wrocław"]));
  const shows = (name) => filter({ zoom: 5 }, { type: 1, properties: { class: "city", name } });
  assert.equal(shows("Berlin"), true);
  assert.equal(shows("Wrocław"), false);
  assert.match(
    read("src/features/map/view/MapLayerSection.tsx"),
    /<FarCityNames cities=\{levels\.level === "country" \? mapCities : null\} baseStyle=\{mapStyle\} \/>/,
  );
});

test("I05: locate goes to zoom 15 and keeps a closer zoom", () => {
  assert.equal(locateZoom(null), 15);
  assert.equal(locateZoom(11), 15);
  assert.equal(locateZoom(17.2), 17.2);
  assert.match(read("src/features/map/MapScreen.tsx"), /useMapLocation\(\{ camera: locateCamera, [^}]*mapZoomRef/);
});

test("I05: locate slides there, without a flight that zooms out on the way", () => {
  const calls = [];
  const camera = { current: { easeTo: (target) => calls.push(target) } };
  const view = createRoot(() => useLocateCamera({ camera, placing: false, composerDocked: false, windowHeight: 800, bottomUiInset: 0 }));
  view.render();
  const target = { center: [17, 51], zoom: 16, duration: 500 };
  view.out.current.flyTo(target);
  assert.deepEqual(calls, [target]);
  view.unmount();
});

test("I06: the searched place and the new post's pin have the web's colours in every theme", () => {
  const look = (name) => mapPinLook({ name, colors: colors[name] });
  assert.deepEqual(look("oled"), { fill: "#4A18AE", icon: "#E8E9FA", ring: "#000000" });
  assert.deepEqual(look("dark"), { fill: "#4A18AE", icon: "#E8E9FA", ring: "#2F3654" });
  assert.deepEqual(look("light"), { fill: "#E8E9FA", icon: "#2F3654", ring: "#f9f7fc" });
  assert.match(read("src/features/map/view/MapLayerSection.tsx"), /draftLabel=\{SPOT_COMPOSER_COPY\[language\]\.markerMoveLabel\}/);
});

test("I04: locate and + have no entering animation and own their position", () => {
  const fabs = read("src/features/map/view/MapFabs.tsx");
  assert.doesNotMatch(fabs + read("src/features/map/view/MapStatusSection.tsx"), /entering=|exiting=/);
  assert.match(fabs, /const position = useAnimatedStyle\(/);
});
