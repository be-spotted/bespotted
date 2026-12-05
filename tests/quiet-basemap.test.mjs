import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);
const { cityLabelFilter, quietBasemap } = await import(new URL("../src/features/map/quietBasemap.ts", import.meta.url).href);

const style = {
  version: 8,
  sources: {},
  layers: [
    { id: "label_country_1", type: "symbol", "source-layer": "place" },
    { id: "place_state", type: "symbol", "source-layer": "place", layout: { "text-field": "x" } },
    { id: "label_city", type: "symbol", "source-layer": "place", minzoom: 3, filter: ["==", ["get", "class"], "city"] },
    { id: "place_town", type: "symbol", "source-layer": "place" },
    { id: "label_village", type: "symbol", "source-layer": "place", minzoom: 9 },
    { id: "meetup_poi_dot", type: "circle", "source-layer": "poi" },
    {
      id: "meetup_poi_label",
      type: "symbol",
      "source-layer": "poi",
      paint: { "text-color": ["match", ["get", "class"], ["park"], "#6AA683", "#9789C8"] },
    },
  ],
};

test("nothing on the base map passes for a post or repeats a city square", () => {
  const quiet = quietBasemap(style);
  const byId = Object.fromEntries(quiet.layers.map((layer) => [layer.id, layer]));
  assert.equal(byId.label_country_1.layout.visibility, "none");
  assert.equal(byId.place_state.layout.visibility, "none");
  assert.equal(byId.place_state.layout["text-field"], "x");
  // Before the areas level: large cities faint, in their own name; towns later.
  assert.equal(byId.label_city.minzoom, 3);
  assert.deepEqual(byId.label_city.layout["text-field"], ["get", "name"]);
  assert.deepEqual(byId.label_city.paint["text-opacity"].slice(0, 2), ["step", ["zoom"]]);
  assert.deepEqual(byId.label_city.paint["text-opacity"].slice(3), [10, 1]);
  assert.deepEqual(byId.label_city.metadata["bespotted:cityFilter"], ["==", ["get", "class"], "city"]);
  assert.equal(byId.place_town.minzoom, 10);
  assert.equal(byId.label_village.minzoom, 9);
  assert.equal(byId.meetup_poi_dot, undefined);
  assert.deepEqual(byId.meetup_poi_label.paint["text-color"].at(-1), "#8D91AA");
  assert.equal(byId.meetup_poi_label.paint["text-color"][3], "#6AA683");
  // The input style is left as it was.
  assert.equal(style.layers.length, 7);
  assert.equal(style.layers[2].minzoom, 3);
});

test("a city with a square is not named again by the base map", () => {
  const base = ["==", ["get", "class"], "city"];
  assert.equal(cityLabelFilter(base, []), base);
  const filter = cityLabelFilter(base, ["Wrocław"]);
  assert.equal(filter[0], "all");
  assert.deepEqual(filter[1], base);
  assert.match(JSON.stringify(filter[2]), /"Wrocław"/);
  assert.equal(cityLabelFilter(null, ["Kraków"])[0], "!");
});

test("the quiet base map runs on every style the web map shows, and only there", () => {
  const handle = readFileSync(new URL("../webapp/src/features/map/mapHandle.ts", import.meta.url), "utf8");
  assert.match(handle, /setStyle\(quietBasemap\(tune\(/);
});

test("at campus zoom bookshops and statues wait with the shops, and stops and road numbers step back", async () => {
  const style = {
    layers: [
      { id: "meetup_poi_label", type: "symbol", "source-layer": "poi", paint: {} },
      { id: "poi_transit", type: "symbol", "source-layer": "poi", paint: { "text-color": "#2E5A80" } },
      { id: "highway-shield-non-us", type: "symbol", "source-layer": "transportation_name", minzoom: 8 },
    ],
  };
  const [poi, transit, shield] = quietBasemap(style).layers;
  const spec = await import(new URL("../node_modules/@maplibre/maplibre-gl-style-spec/dist/index.mjs", import.meta.url).href);
  const parsed = spec.expression.createPropertyExpression(poi.paint["text-opacity"], spec.latest.paint_symbol["text-opacity"]);
  assert.equal(parsed.result, "success", JSON.stringify(parsed.value));
  const at = (zoom, properties) => parsed.value.evaluate({ zoom }, { type: "Point", properties });
  assert.equal(at(15, { class: "library", subclass: "books" }), 0, "a bookshop is a shop");
  assert.equal(at(15, { class: "art_gallery", subclass: "artwork" }), 0, "a statue waits");
  assert.equal(at(15, { class: "library", subclass: "library" }), 1, "a library keeps its name");
  assert.equal(at(15, { class: "college", subclass: "university" }), 1);
  assert.equal(at(15, { class: "park", subclass: "park" }), 0.6);
  assert.equal(at(15, { class: "bus", subclass: "bus_stop" }), 0.6);
  assert.equal(at(16.6, { class: "library", subclass: "books" }), 0.6);
  assert.equal(at(17, { class: "fast_food", subclass: "fast_food" }), 1);
  assert.equal(transit.paint["text-color"], "#8D91AA");
  assert.equal(shield.maxzoom, 14);
});
