import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { mapView, restsCenteredOn } = await import("../src/features/map/view/mapViewStore.ts");
const { mapControlBoxes } = await import("../src/features/map/view/mapControls.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("locate shows centred only while the map rests on the person from street level", () => {
  const person = [17.06, 51.1];
  assert.equal(restsCenteredOn({ center: person, zoom: 15 }, person), true);
  assert.equal(restsCenteredOn({ center: [17.061, 51.1], zoom: 15 }, person), false);
  assert.equal(restsCenteredOn({ center: person, zoom: 11 }, person), false);
  assert.equal(restsCenteredOn({ center: person, zoom: 15 }, null), false);
  mapView.reset();
  let calls = 0;
  const stop = mapView.subscribeUserMoves(() => (calls += 1));
  mapView.moveStarted(false);
  assert.equal(mapView.isUserMoving(), false);
  mapView.moveStarted(true);
  mapView.moveStarted(true);
  assert.equal(mapView.isUserMoving(), true);
  mapView.settled({ center: person, zoom: 15, bearing: 0, pitch: 0, bounds: [17, 51, 17.1, 51.2] }, true);
  assert.equal(mapView.isUserMoving(), false);
  assert.equal(calls, 2);
  stop();
  mapView.reset();
  const status = read("src/features/map/view/MapFabs.tsx");
  assert.match(status, /name=\{centered \? "crosshairs-gps" : "crosshairs"\}/);
  assert.match(status, /color=\{centered \? colors\.accent : colors\.textSecondary\}/);
  assert.doesNotMatch(status, /<Spinner size=\{22\}/);
});

test("a stale list says so in one short pill with an icon retry, never over a covered map", () => {
  const status = read("src/features/map/view/MapStatusSection.tsx");
  assert.match(status, /ctx\.feedStale && !ctx\.feedLoadFailed && !covered \?/);
  assert.match(status, /onRetry=\{\(\) => void ctx\.loadSpots\(false, true\)\}/);
  const note = read("src/features/map/view/MapStaleNote.tsx");
  assert.match(note, /accessibilityLabel=\{copy\.feedRetry\}/);
  assert.match(note, /<Icon name="refresh" size=\{20\}/);
  assert.match(note, /accessibilityLabel=\{`\$\{short\}\. \$\{full\}`\}/);
  assert.match(read("src/features/map/feed/useSpotFeed.ts"), /\n\s+feedStale,\n/);
});

test("tabs share the row by their labels, so a long one is never cut", () => {
  const tabs = read("src/ui/lists/Tabs.tsx");
  assert.match(tabs, /flexGrow: fit \? 0 : 1,\s+flexShrink: fit \? 0 : 1,\s+flexBasis: "auto"/);
  const group = read("src/features/map/view/SpotGroupFeed.tsx");
  assert.match(group, /export function SpotGroupHeader\(/);
  assert.match(group, /paddingRight: topRow \? TOP_ACTIONS_ROOM : space\[3\]/);
});

test("the map sources sit top left and the round buttons go in a row on a short screen", () => {
  assert.match(read("src/features/map/view/MapLayerSection.tsx"), /<MapSourcesButton language=\{language\} lightMap=\{lightMap\} topInset=\{topUiInset \?\? 0\} \/>/);
  const size = { width: 800, height: 380 };
  const boxes = mapControlBoxes({ size, topInset: 0, compass: null, sheetTop: 250, locate: true, add: true, row: true });
  const [add, locate] = boxes.slice(-2);
  assert.equal(add.bottom, locate.bottom);
  assert.ok(locate.right < add.left);
});
