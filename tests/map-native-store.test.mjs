import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { cityNearCenter } = await import("../src/features/map/view/useMapMarkerLevels.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("zooming toward the country's cities fetches the one nearest the middle of the view", () => {
  const cities = [
    { name: "Wrocław", latitude: 51.11, longitude: 17.03 },
    { name: "Opole", latitude: 50.67, longitude: 17.93 },
    { name: "Kraków", latitude: 50.06, longitude: 19.94 },
  ];
  const rest = { center: [17.2, 51.0], bounds: [16, 50.3, 18.5, 51.5] };
  assert.equal(cityNearCenter(cities, rest).name, "Wrocław");
  assert.equal(cityNearCenter(cities, { center: [17.2, 51.0], bounds: [10, 40, 11, 41] }), null);
});

test("the app keeps the map's own posts beside the feed, as on the web", () => {
  const state = read("src/features/map/screen/useMapScreenState.ts");
  assert.match(state, /const spotStore = useMapSpotStore\(\);/);
  assert.match(state, /\.\.\.spotStore,/);
  const list = read("src/features/map/feed/useSpotList.ts");
  assert.match(list, /ingestSpots\(next, options\?\.coverage \?\? null\);/);
  assert.match(list, /pruneMapSpots\(\);/);
  const feed = read("src/features/map/feed/useSpotFeed.ts");
  assert.match(feed, /\n    mapSpots,\n/);
  assert.doesNotMatch(feed, /mapSpots: null/);
  const screen = read("src/features/map/MapScreen.tsx");
  assert.match(screen, /mapSpots: \{ keepMapSpotsFor: state\.keepMapSpotsFor, ingestMapSpots: state\.ingestMapSpots, ingestMapPoints: state\.ingestMapPoints \}/);
  assert.match(screen, /useMapSpotMetrics\(\{ mapSpots: state\.mapSpots, distanceKm: ctx\.distanceKm \}\)/);
  assert.match(screen, /useMapSpotCards\(\{/);
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /usePinsGoingOut\(ctx\.mapSpotsWithMetrics, reduced\)/);
  assert.doesNotMatch(layer, /ctx\.spotsWithMetrics/);
  assert.match(layer, /withMapCard\(spot, openSpotDetail\)/);
  assert.match(layer, /openCity: ctx\.openCountryCity,/);
  assert.match(read("src/features/map/view/useMapCountry.ts"), /prefetchCityPoints\(city\);\s+openCountryCity\(\);/);
  const levels = read("src/features/map/view/useMapMarkerLevels.ts");
  assert.match(read("src/features/map/view/useMapCountry.ts"), /mapPostsReady, ingestCityPoints \}\);/);
  assert.match(read("src/features/map/screen/useMapScreenAccount.ts"), /!isMapOnlySpot\(spot\.id\)/);
});
