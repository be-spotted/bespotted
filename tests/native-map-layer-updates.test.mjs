import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { sameSpec } = await import("../src/features/map/view/sameSpec.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("a map layer whose spec reads the same skips the render", () => {
  const spec = () => ({
    id: "spot-pin-body",
    type: "symbol",
    filter: ["all", ["==", ["get", "level"], "spots"], ["!", ["in", ["get", "spotId"], ["literal", ["a", "b"]]]]],
    layout: { "icon-image": ["get", "pinImage"], "icon-size": 0.5 },
    paint: { "icon-opacity": 1, "icon-opacity-transition": { duration: 300, delay: 0 } },
  });
  assert.equal(sameSpec(spec(), spec()), true);
  assert.equal(sameSpec(spec(), { ...spec(), filter: ["all", ["==", ["get", "level"], "spots"]] }), false);
  assert.equal(sameSpec(spec(), { ...spec(), paint: { ...spec().paint, "icon-opacity": 0.4 } }), false);
  assert.equal(sameSpec({ a: 1 }, { a: 1, b: undefined }), false);
  assert.equal(sameSpec([1, 2], { 0: 1, 1: 2 }), false);
  for (const file of ["SpotMarkerLayers", "GroupTransitLayers", "UserLocationLayers", "FarCityNames", "PlacingCircleLayers", "TilePlaceProbe"]) {
    const source = read(`src/features/map/view/${file}.tsx`);
    assert.match(source, /import \{ Layer \} from "\.\/StableLayer";/, file);
    assert.doesNotMatch(source, /import \{[^}]*\bLayer\b[^}]*\} from "@maplibre\/maplibre-react-native"/, file);
  }
});

test("a pin hidden from the front stack sets no filter on the stacks behind it", () => {
  const layers = read("src/features/map/view/SpotMarkerLayers.tsx");
  assert.match(layers, /const hiddenBehind = depth\.behind\.map\(\(ids\) => ids\.filter\(\(id\) => hidden\.has\(id\)\)\);/);
  assert.match(layers, /\[NOT_STACKED, \.\.\.without\(hiddenSpotIds\.filter\(\(id\) => !stacked\.has\(id\)\)\)\]/);
  assert.match(read("src/features/map/view/useSpotOverlays.tsx"), /useMemo\(\(\) => \(openId \? \[openId\] : NO_IDS\), \[openId\]\)/);
});

test("the map renders for what it draws, not for the feed it never reads", () => {
  const fields = read("src/features/map/view/sectionFields.ts");
  const map = fields.slice(0, fields.indexOf("FEED_SECTION_FIELDS"));
  for (const unused of ["activeHubId", "feedFollowingOnly", "hideOfficialPosts", "displayedSpots"]) assert.doesNotMatch(map, new RegExp(`\\b${unused}:`), unused);
  assert.match(map, /inFeedRow: "handler",/);
  assert.match(read("src/features/map/view/usePinTap.ts"), /feedSheetLevel === "peek" && inFeedRow\(spot\.id\)/);
});

test("a level switch's copied squares read their count as the real squares do", () => {
  const transit = read("src/features/map/view/GroupTransitLayers.tsx");
  assert.match(transit, /Array\.isArray\(square\) && typeof square\[0\] === "number" \? \["literal", square\] : square/);
});

test("the Android map is on a MapLibre that survives removing a layer of a replaced style", () => {
  const config = read("app.config.ts");
  const version = config.match(/\["@maplibre\/maplibre-react-native", \{ android: \{ nativeVersion: "(\d+)\.(\d+)\.(\d+)" \} \}\]/);
  assert.ok(version, "nativeVersion is set");
  const [major, minor] = version.slice(1).map(Number);
  assert.ok(major > 13 || (major === 13 && minor >= 3), "maplibre-native #4300 is in 13.3.0");
});
