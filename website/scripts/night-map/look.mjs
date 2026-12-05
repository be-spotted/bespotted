// The homepage's night look over the app's map data: river, parks and lit 3D buildings.
// No roads and no text: nothing can jump while the camera moves, and no glyphs are needed.
const POLYGON = ["match", ["geometry-type"], ["MultiPolygon", "Polygon"], true, false];
const CANVAS = "#060810";
const WATER = "#0f2a52";
const WATER_GLOW = "#6c9bf5";
const PARK = "#0d2f27";
const GRASS = "#0b2822";

const land = (id, sourceLayer, classes, color) => ({
  id,
  type: "fill",
  source: "openmaptiles",
  "source-layer": sourceLayer,
  filter: ["all", POLYGON, ["in", ["get", "class"], ["literal", classes]]],
  paint: { "fill-antialias": false, "fill-color": color },
});

export const lookLayers = () => [
  { id: "background", type: "background", paint: { "background-color": CANVAS } },
  land("wood", "landcover", ["wood"], PARK),
  land("grass", "landcover", ["grass"], GRASS),
  land("park", "landuse", ["park", "garden", "pitch", "playground", "stadium"], PARK),
  {
    id: "water",
    type: "fill",
    source: "openmaptiles",
    "source-layer": "water",
    filter: ["all", POLYGON, ["!=", ["get", "brunnel"], "tunnel"]],
    paint: { "fill-antialias": false, "fill-color": WATER },
  },
  {
    id: "water-glow",
    type: "line",
    source: "openmaptiles",
    "source-layer": "water",
    filter: ["all", POLYGON, ["!=", ["get", "brunnel"], "tunnel"]],
    paint: { "line-blur": 6, "line-color": WATER_GLOW, "line-opacity": 0.35, "line-width": 6 },
  },
  {
    id: "waterway",
    type: "line",
    source: "openmaptiles",
    "source-layer": "waterway",
    paint: { "line-color": WATER, "line-width": 2 },
  },
  {
    id: "building",
    type: "fill-extrusion",
    source: "openmaptiles",
    "source-layer": "building",
    paint: {
      "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
      "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 6], 4, "#262a46", 14, "#333761", 30, "#4d498c", 60, "#7a6cd0", 100, "#b39fef"],
      "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
      "fill-extrusion-vertical-gradient": true,
    },
  },
];

export const LIGHT = { anchor: "viewport", color: "#ffffff", intensity: 0.42, position: [1.3, 195, 28] };
