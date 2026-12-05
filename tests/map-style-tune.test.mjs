import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);
const { mapStyleOverridesForTone, resolveTuningTone, tuneMapStyle } = await import(
  new URL("../src/features/map/mapStyleTuning.ts", import.meta.url).href
);

const sampleStyle = {
  version: 8,
  sources: {},
  layers: [
    { id: "background", type: "background", paint: { "background-color": "rgb(12,12,12)" } },
    { id: "water", type: "fill", source: "openmaptiles", "source-layer": "water", paint: { "fill-color": "rgb(27,27,29)" } },
    { id: "landuse_park", type: "fill", source: "openmaptiles", "source-layer": "landuse", paint: { "fill-color": "rgb(32,32,32)" } },
    { id: "landcover_wood", type: "fill", source: "openmaptiles", "source-layer": "landcover", paint: { "fill-color": "rgb(32,32,32)", "fill-opacity": 0.8 } },
    { id: "building", type: "fill", source: "openmaptiles", "source-layer": "building", paint: { "fill-color": "rgb(10,10,10)", "fill-outline-color": "rgb(27,27,29)" } },
    { id: "highway_minor", type: "line", source: "openmaptiles", "source-layer": "transportation", paint: { "line-color": "#181818", "line-width": 2 } },
  ],
};

test("light tone tones Liberty roads and water toward the brand", () => {
  const liberty = {
    version: 8,
    sources: {},
    layers: [
      { id: "water", type: "fill", paint: { "fill-color": "rgb(158,189,255)" } },
      { id: "road_trunk_primary", type: "line", paint: { "line-color": "#fea", "line-width": 3 } },
      { id: "road_trunk_primary_casing", type: "line", paint: { "line-color": "#e9ac77" } },
    ],
  };
  const tuned = tuneMapStyle(liberty, "light");
  const paintFor = (id) => tuned.layers.find((layer) => layer.id === id).paint;
  assert.equal(paintFor("water")["fill-color"], "#B5CAEC");
  assert.equal(paintFor("road_trunk_primary")["line-color"], "#FFFFFF");
  assert.equal(paintFor("road_trunk_primary")["line-width"], 3);
  assert.equal(paintFor("road_trunk_primary_casing")["line-color"], "#ABA3C6");
  assert.notEqual(mapStyleOverridesForTone("light"), mapStyleOverridesForTone("dark"));
});

test("dark tone repaints greenery, water and buildings away from flat greys", () => {
  const tuned = tuneMapStyle(sampleStyle, "dark");
  const paintFor = (id) => tuned.layers.find((layer) => layer.id === id).paint;
  assert.equal(paintFor("background")["background-color"], "#191D30");
  assert.equal(paintFor("water")["fill-color"], "#1C3A60");
  assert.equal(paintFor("landuse_park")["fill-color"], "#1F4A38");
  assert.equal(paintFor("landcover_wood")["fill-color"], "#1D4333");
  assert.equal(paintFor("building")["fill-color"], "#252B45");
  assert.equal(paintFor("highway_minor")["line-color"], "#3C4469");
  assert.equal(paintFor("highway_minor")["line-width"], 2);
});

test("a repainted fill drops the pattern that would hide its color", () => {
  const style = {
    version: 8,
    sources: {},
    layers: [
      { id: "landcover_wood", type: "fill", paint: { "fill-color": "rgb(32,32,32)", "fill-pattern": "wood-pattern" } },
      { id: "landcover_wetland", type: "fill", paint: { "fill-pattern": "wetland_bg_11" } },
    ],
  };
  const tuned = tuneMapStyle(style, "dark");
  const paintFor = (id) => tuned.layers.find((layer) => layer.id === id).paint;
  assert.deepEqual(paintFor("landcover_wood"), { "fill-color": "#1D4333" });
  assert.equal(paintFor("landcover_wetland")["fill-pattern"], "wetland_bg_11");
});

// Relative luminance, to compare how light two map colors are.
const luminance = (hex) =>
  [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);

test("each dark tone keeps ground, buildings, streets and main roads apart", () => {
  const style = {
    version: 8,
    sources: {},
    layers: ["background", "building", "highway_minor", "highway_major_inner"].map((id) => ({ id, type: "fill", paint: {} })),
  };
  for (const tone of ["dark", "oled"]) {
    const tuned = tuneMapStyle(style, tone);
    const color = (id, key) => luminance(tuned.layers.find((layer) => layer.id === id).paint[key]);
    const steps = [
      color("background", "background-color"),
      color("building", "fill-color"),
      color("highway_minor", "line-color"),
      color("highway_major_inner", "line-color"),
    ];
    for (let index = 1; index < steps.length; index += 1) assert.ok(steps[index] > steps[index - 1], `${tone} step ${index}`);
  }
});

test("the light map keeps white streets a clear step above the ground, and buildings below it", () => {
  const style = {
    version: 8,
    sources: {},
    layers: [
      ...["background", "building", "road_minor", "road_minor_casing"].map((id) => ({ id, type: "fill", paint: {} })),
      { id: "road_transit_rail_hatching", type: "line", paint: { "line-color": "#bbb" } },
      { id: "road_one_way_arrow", type: "symbol", layout: { "icon-image": "arrow" } },
    ],
  };
  const tuned = tuneMapStyle(style, "light");
  const paintFor = (id) => tuned.layers.find((layer) => layer.id === id).paint;
  const ground = luminance(paintFor("background")["background-color"]);
  const street = luminance(paintFor("road_minor")["line-color"]);
  assert.ok((street + 0.05) / (ground + 0.05) >= 1.2, "a street stands out from the ground");
  assert.ok(luminance(paintFor("building")["fill-color"]) < ground);
  assert.ok(luminance(paintFor("road_minor_casing")["line-color"]) < ground);
  assert.equal(paintFor("road_transit_rail_hatching")["line-opacity"], 0);
  assert.equal(paintFor("road_one_way_arrow")["icon-opacity"], 0);
});

test("footpaths are one thin solid line, not a row of dashes", () => {
  const dashed = { "line-color": "#fff", "line-dasharray": [1, 0.7], "line-width": 10 };
  const style = {
    version: 8,
    sources: {},
    layers: [
      { id: "road_path_pedestrian", type: "line", paint: dashed },
      { id: "highway_path", type: "line", paint: dashed },
    ],
  };
  for (const tone of ["light", "dark", "oled"]) {
    for (const layer of tuneMapStyle(style, tone).layers) {
      if (!mapStyleOverridesForTone(tone)[layer.id]) continue;
      assert.ok(!("line-dasharray" in layer.paint), `${tone} ${layer.id}`);
      assert.equal(layer.paint["line-width"][0], "interpolate");
    }
  }
  assert.deepEqual(style.layers[0].paint, dashed);
});

test("the light map draws buildings flat at every zoom", () => {
  const style = {
    version: 8,
    sources: {},
    layers: [
      { id: "building", type: "fill", minzoom: 13, maxzoom: 14, paint: { "fill-color": "#ccc" } },
      { id: "building-3d", type: "fill-extrusion", minzoom: 14, paint: { "fill-extrusion-opacity": 0.8 } },
      { id: "road_area_pattern", type: "fill", paint: { "fill-pattern": "pedestrian_polygon" } },
    ],
  };
  const tuned = tuneMapStyle(style, "light");
  assert.deepEqual(tuned.layers.map((layer) => layer.id), ["building", "road_area_pattern"]);
  assert.equal(tuned.layers[0].minzoom, 13);
  assert.ok(!("maxzoom" in tuned.layers[0]));
  assert.deepEqual(tuned.layers[1].paint, { "fill-color": "#F6F4FB" });
  assert.equal(style.layers.length, 3);
  assert.equal(style.layers[0].maxzoom, 14);
});

test("the light map ends the protected-area wash before the streets show", () => {
  const style = { version: 8, sources: {}, layers: [{ id: "park", type: "fill", paint: { "fill-opacity": 0.7 } }] };
  const opacity = tuneMapStyle(style, "light").layers[0].paint["fill-opacity"];
  assert.deepEqual(opacity.slice(0, 3), ["interpolate", ["linear"], ["zoom"]]);
  assert.deepEqual(opacity.slice(-2), [12, 0]);
});

test("tuning copies paint instead of mutating the input style", () => {
  tuneMapStyle(sampleStyle, "dark");
  assert.deepEqual(
    sampleStyle.layers.find((layer) => layer.id === "building").paint,
    { "fill-color": "rgb(10,10,10)", "fill-outline-color": "rgb(27,27,29)" },
  );
});

test("oled tone uses a true-black canvas", () => {
  const tuned = tuneMapStyle(sampleStyle, "oled");
  assert.equal(
    tuned.layers.find((layer) => layer.id === "background").paint[
      "background-color"
    ],
    "#000000",
  );
  assert.notEqual(mapStyleOverridesForTone("oled"), mapStyleOverridesForTone("dark"));
});

test("unknown layer ids from a style revision are silently ignored", () => {
  const tuned = tuneMapStyle(
    { ...sampleStyle, layers: [{ id: "future_park_layer", type: "fill", paint: {} }] },
    "dark",
  );
  assert.deepEqual(tuned.layers[0].paint, {});
});

test("the dark map provider keeps its dark palette regardless of a light tone", () => {
  assert.equal(resolveTuningTone(true, "light"), "dark");
  assert.equal(resolveTuningTone(true, "oled"), "oled");
  assert.equal(resolveTuningTone(false, "light"), "light");
  assert.equal(resolveTuningTone(false, "dark"), "light");
});

test("polish ui labels places with name:pl, then the local name", () => {
  const style = {
    version: 8,
    sources: {},
    layers: [
      {
        id: "place_city",
        type: "symbol",
        layout: {
          "text-field": ["case", ["has", "name:nonlatin"], ["concat", ["get", "name:latin"], "\n", ["get", "name:nonlatin"]], ["coalesce", ["get", "name_en"], ["get", "name"]]],
        },
      },
      { id: "road_shield", type: "symbol", layout: { "text-field": ["to-string", ["get", "ref"]] } },
    ],
  };
  const polish = tuneMapStyle(style, "light", "pl");
  assert.deepEqual(polish.layers[0].layout["text-field"], ["coalesce", ["get", "name:pl"], ["get", "name"]]);
  assert.deepEqual(polish.layers[1].layout["text-field"], ["to-string", ["get", "ref"]]);
  assert.equal(tuneMapStyle(style, "light", "en"), style);
  assert.match(JSON.stringify(style.layers[0].layout["text-field"]), /name_en/);
});

const vectorStyle = {
  version: 8,
  sources: { openmaptiles: { type: "vector", url: "https://example.org/planet" } },
  layers: [
    { id: "background", type: "background", paint: {} },
    { id: "landuse_park", type: "fill", source: "openmaptiles", "source-layer": "landuse", paint: {} },
    { id: "place_city", type: "symbol", source: "openmaptiles", "source-layer": "place", layout: {} },
  ],
};

test("dark tones add green areas under the map and meetup places on top of it", () => {
  for (const tone of ["dark", "oled"]) {
    const ids = tuneMapStyle(vectorStyle, tone, "pl").layers.map((layer) => layer.id);
    assert.ok(ids.indexOf("meetup_leisure_area") < ids.indexOf("place_city"), tone);
    assert.ok(ids.indexOf("meetup_green_area") < ids.indexOf("place_city"), tone);
    assert.deepEqual(ids.slice(-4), ["meetup_poi_dot", "meetup_poi_label_r20", "meetup_poi_label_r7", "meetup_poi_label"], tone);
  }
  const label = tuneMapStyle(vectorStyle, "oled", "pl").layers.at(-1);
  assert.deepEqual(label.layout["text-field"], ["coalesce", ["get", "name:pl"], ["get", "name"]]);
  assert.match(JSON.stringify(label.filter), /"cafe"/);
  assert.doesNotMatch(JSON.stringify(label.filter), /"shop"/);
});

test("place names are split by rank, most important on top, with no sort key", () => {
  const labels = tuneMapStyle(vectorStyle, "dark", "pl").layers.filter((layer) => layer.id.startsWith("meetup_poi_label"));
  assert.deepEqual(labels.map((layer) => layer.id), ["meetup_poi_label_r20", "meetup_poi_label_r7", "meetup_poi_label"]);
  for (const layer of labels) assert.equal(layer.layout["symbol-sort-key"], undefined, layer.id);
  assert.deepEqual(labels.map((layer) => JSON.stringify(layer.filter[2])), [
    JSON.stringify([">=", ["get", "rank"], 20]),
    JSON.stringify(["all", [">=", ["get", "rank"], 7], ["<", ["get", "rank"], 20]]),
    JSON.stringify(["<", ["get", "rank"], 7]),
  ]);
});

test("meetup layers are added once and never into a style without the vector source", () => {
  const once = tuneMapStyle(vectorStyle, "dark");
  const twice = tuneMapStyle(once, "dark");
  assert.equal(twice.layers.filter((layer) => layer.id === "meetup_poi_label").length, 1);
  assert.ok(!tuneMapStyle(sampleStyle, "dark").layers.some((layer) => layer.id.startsWith("meetup_")));
});

test("the light style keeps only meetup POIs and leaves transit icons alone", () => {
  const style = {
    version: 8,
    sources: {},
    layers: [
      { id: "poi_r1", type: "symbol", "source-layer": "poi", filter: [">=", ["get", "rank"], 1], layout: {} },
      { id: "poi_transit", type: "symbol", "source-layer": "poi", filter: ["==", ["get", "class"], "bus"], layout: {} },
    ],
  };
  const tuned = tuneMapStyle(style, "light", "en");
  assert.equal(tuned.layers[0].filter[0], "all");
  assert.deepEqual(tuned.layers[0].filter[1], [">=", ["get", "rank"], 1]);
  assert.match(JSON.stringify(tuned.layers[0].filter[2]), /"park"/);
  assert.deepEqual(tuned.layers[1].filter, ["==", ["get", "class"], "bus"]);
  assert.deepEqual(style.layers[0].filter, [">=", ["get", "rank"], 1]);
});

test("meetup places and parks stay one step quieter than spots", () => {
  const dark = tuneMapStyle(vectorStyle, "oled", "pl").layers;
  const paint = (id) => dark.find((layer) => layer.id === id).paint;
  assert.ok(paint("meetup_green_area")["fill-opacity"] < 0.75);
  assert.ok(paint("meetup_poi_dot")["circle-opacity"] < 1);
  assert.ok(paint("meetup_poi_label")["text-opacity"] < 1);
  const light = tuneMapStyle(
    {
      version: 8,
      sources: {},
      layers: [{ id: "poi_r1", type: "symbol", "source-layer": "poi", layout: {}, paint: { "text-color": "#666" } }],
    },
    "light",
  ).layers[0].paint;
  assert.equal(light["text-color"], "#666");
  assert.ok(light["icon-opacity"] < 1);
  assert.ok(light["text-opacity"] < 1);
});

test("city labels drop the dot the hosted sprite does not have, and keep their text", () => {
  const dark = {
    version: 8,
    sources: {},
    layers: [
      {
        id: "place_city",
        type: "symbol",
        layout: { "icon-image": ["step", ["zoom"], "circle-11", 9, ""], "text-field": ["get", "name"] },
      },
      { id: "poi", type: "symbol", layout: { "icon-image": "circle_11", "text-field": ["get", "name"] } },
    ],
  };
  const tuned = tuneMapStyle(dark, "dark");
  const layoutFor = (id) => tuned.layers.find((layer) => layer.id === id).layout;
  assert.equal("icon-image" in layoutFor("place_city"), false);
  assert.deepEqual(layoutFor("place_city")["text-field"], ["get", "name"]);
  assert.equal(layoutFor("poi")["icon-image"], "circle_11");
  assert.equal("icon-image" in dark.layers[0].layout, true);
});
