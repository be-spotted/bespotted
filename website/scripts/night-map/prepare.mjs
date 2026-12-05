// Builds website/public/map/<version>/ so the homepage map needs no third party.
// Usage, from the repo root, with MapLibre unpacked at the webapp's version:
//   node website/scripts/night-map/prepare.mjs <path to maplibre-gl/dist>
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { LIGHT, lookLayers } from "./look.mjs";
import { readStyleNeeds, slimTile } from "./slim-tile.mjs";

const VERSION = "v5";
const OUT = resolve("website/public/map", VERSION);
const USER_AGENT = "bespotted-site-build";
const TILE_JSON = "https://tiles.openfreemap.org/planet";
// Tile coverage as [west, south, east, north]: what the seven stops of the tour can see,
// up to the horizon when the camera looks south over the Odra.
const COVERAGE = [17.0, 51.065, 17.13, 51.14];
const TILE_ZOOM = 14;
const TILE_EXTENT = 1024;
// Soft fills, so half the precision does not show and costs far fewer bytes.
const FILL_EXTENT = 512;
const DRAWN_CLASSES = {
  landcover: new Set(["wood", "grass"]),
  landuse: new Set(["park", "pitch", "playground", "garden", "stadium"]),
};

const [, , maplibreDist] = process.argv;
// Everything under /map is cached as immutable, so a new build needs a new folder.
if (existsSync(OUT)) throw new Error(`${OUT} exists. Bump VERSION here and BASE in night-map-film.js.`);

// A 404 or 204 means nothing to draw there. Any other failure must stop the build.
const fetchBytes = async (url) => {
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (response.status === 404 || response.status === 204) return null;
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return Buffer.from(await response.arrayBuffer());
};
const write = (path, data) => {
  const target = join(OUT, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, data);
};
const inPool = async (items, size, work) => {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length) await work(queue.shift());
  }));
};
const tileAt = (zoom, lng, lat) => {
  const count = 2 ** zoom;
  const radians = (lat * Math.PI) / 180;
  return [
    Math.floor(((lng + 180) / 360) * count),
    Math.floor(((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * count),
  ];
};

const { tiles: [tileTemplate] } = await (await fetch(TILE_JSON, { headers: { "User-Agent": USER_AGENT } })).json();
const style = {
  version: 8,
  light: LIGHT,
  sources: {
    openmaptiles: { type: "vector", minzoom: TILE_ZOOM, maxzoom: TILE_ZOOM, bounds: COVERAGE, tiles: [] },
  },
  layers: lookLayers(),
};
write("style.json", JSON.stringify(style));

const styleNeeds = readStyleNeeds(style);
const keepFeatureIn = (name) => {
  if (DRAWN_CLASSES[name]) return (properties) => DRAWN_CLASSES[name].has(properties.class);
  return undefined;
};
const plan = new Map(
  [...styleNeeds].map(([name, need]) => [
    name,
    { keys: need.keys, keepFeature: keepFeatureIn(name), extent: DRAWN_CLASSES[name] ? FILL_EXTENT : TILE_EXTENT },
  ]),
);

const [west, south, east, north] = COVERAGE;
const [minX, maxY] = tileAt(TILE_ZOOM, west, south);
const [maxX, minY] = tileAt(TILE_ZOOM, east, north);
const tiles = [];
for (let x = minX; x <= maxX; x += 1) for (let y = minY; y <= maxY; y += 1) tiles.push([x, y]);
await inPool(tiles, 6, async ([x, y]) => {
  const url = tileTemplate.replace("{z}", TILE_ZOOM).replace("{x}", x).replace("{y}", y);
  const bytes = await fetchBytes(url);
  if (bytes) write(`tiles/${TILE_ZOOM}/${x}/${y}.pbf`, slimTile(bytes, plan, TILE_EXTENT));
});
for (const file of ["maplibre-gl.mjs", "maplibre-gl-shared.mjs", "maplibre-gl-worker.mjs"]) {
  copyFileSync(join(maplibreDist, file), join(OUT, file));
}
copyFileSync(join(maplibreDist, "..", "LICENSE.txt"), join(OUT, "MAPLIBRE-LICENSE.txt"));
console.log(`Wrote ${tiles.length} tiles to ${OUT}`);
