import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { hubLabelShift, hubLabelWidth, highlightedCityGroup, HUB_LABEL_MAX_WIDTH } = await import(
  "../src/features/map/view/hubLabelPlacement.ts"
);
const { mapOpenLayers } = await import("../src/features/map/navigation/mapLayers.ts");
const { openLayerKeys, topLayer } = await import("../src/features/map/navigation/layerStack.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const camera = { center: [17.03, 51.11], zoom: 7, bearing: 0 };
const size = { width: 390, height: 700 };

test("a place name stays inside the screen while its tail keeps to its square", () => {
  assert.equal(hubLabelShift({ id: "c", latitude: 51.11, longitude: 17.03 }, 100, camera, size), 0);
  const west = hubLabelShift({ id: "w", latitude: 51.11, longitude: 15.0 }, 100, camera, size);
  assert.ok(west > 0);
  const east = hubLabelShift({ id: "e", latitude: 51.11, longitude: 19.1 }, 100, camera, size);
  assert.ok(east < 0);
  assert.equal(hubLabelWidth("Wrocław", null) < HUB_LABEL_MAX_WIDTH, true);
  assert.equal(hubLabelWidth("A very long name of a city far away", "+3"), HUB_LABEL_MAX_WIDTH);
});

test("a city row lights its own square, or the neighbour's it merged into", () => {
  const groups = [
    { id: "city:Gdańsk", kind: "city", latitude: 54.35, longitude: 18.65 },
    { id: "city:Wrocław", kind: "city", latitude: 51.11, longitude: 17.03 },
    { id: "place:x", kind: "place", latitude: 54.52, longitude: 18.53 },
  ];
  assert.equal(highlightedCityGroup(groups, { latitude: 51.11, longitude: 17.03 }), "city:Wrocław");
  assert.equal(highlightedCityGroup(groups, { latitude: 54.52, longitude: 18.53 }), "city:Gdańsk");
  assert.equal(highlightedCityGroup(groups, null), null);
});

test("a place's panel and a city opened from the country are one Back each", () => {
  const flags = Object.fromEntries(
    Object.keys(mapOpenLayers({})).map((key) => [key, false]),
  );
  const open = mapOpenLayers({ ...flags, countryReturn: true, listOpen: true, groupOpen: true });
  assert.deepEqual(openLayerKeys(open), ["country", "list", "group"]);
  assert.equal(topLayer(open), "group");
  const back = read("src/features/map/navigation/useMapLayerBack.ts");
  assert.match(back, /country: c\.returnToCountry,/);
  assert.match(back, /group: c\.closeSpotGroup,/);
});

test("the feed shows a place's panel, and the country as Polska teraz rows and city cards", () => {
  const section = read("src/features/map/view/FeedSection.tsx");
  assert.match(section, /<SpotGroupFeed ctx=\{\{ \.\.\.ctx, spotGroup \}\}/);
  assert.match(section, /<CountryRows ctx=\{ctx\}/);
  assert.match(section, /<CityCards ctx=\{ctx\}/);
  assert.match(section, /COUNTRY_PANEL_COPY\[language\]\.title/);
  const panel = read("src/features/map/view/CountryPanel.tsx");
  assert.ok(panel.indexOf("cityCountsLine(item, ctx.language)") < panel.lastIndexOf("teaserOf(item, ctx)"));
  assert.match(panel, /countryView\.setHighlighted\(name\)/);
  const group = read("src/features/map/view/SpotGroupFeed.tsx");
  assert.match(group, /SPOT_GROUP_SORTS\.map/);
  assert.match(group, /loadMapSpotCards\(missingKey\.split\(","\)\)/);
  const country = read("src/features/map/view/useMapCountry.ts");
  assert.match(country, /if \(feedSheetLevel === "full"\) snapFeedSheet\("peek"\);/);
  assert.match(country, /mapView\.followNextMove\(\);/);
  assert.match(read("src/features/map/view/useMapGroupOpen.ts"), /useSpotGroupPanel\(\{ \.\.\.input, showFeedLevel: snapFeedSheet, wide: false \}\)/);
  assert.match(read("src/features/map/view/SpotMarkerLayers.tsx"), /\["==", \["get", "groupId"\], highlightedGroupId\]/);
});

test("the country view matches the web phone: its name in place of the feed names, Poland clear of the cards", () => {
  const section = read("src/features/map/view/FeedSection.tsx");
  assert.match(section, /title=\{country \? COUNTRY_PANEL_COPY\[language\]\.title : undefined\}/);
  assert.match(section, /ctx\.activeFeedArea && !country && !ctx\.feedStale/);
  const switcher = read("src/features/map/view/FeedSwitcher.tsx");
  assert.match(switcher, /if \(title\) \{/);
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /COUNTRY_INSETS = \{ top: 72, right: 84, bottom: 12, left: 12 \}/);
  assert.match(layer, /countryCamera\(mapSize\.width, mapSize\.height, insets\)/);
  assert.match(read("src/features/map/view/hubLabelPlacement.ts"), /const EDGE = 12;/);
});
