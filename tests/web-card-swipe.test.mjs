import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

// By URL, so the app's type check does not follow it into the web app.
const { createCardSwipe, swipeBetween } = await import(new URL("../webapp/src/features/map/cardSwipe.ts", import.meta.url).href);

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

// Three cards 340px apart, and two last cards that share the end of the row.
const stops = [
  { id: "a", left: 0 },
  { id: "b", left: 340 },
  { id: "c", left: 680 },
  { id: "d", left: 760 },
  { id: "e", left: 760 },
];

test("the row between two cards gives both and how far it is from the left one", () => {
  assert.deepEqual(swipeBetween(stops, 0), { leftId: "a", rightId: "b", share: 0 });
  assert.deepEqual(swipeBetween(stops, 85), { leftId: "a", rightId: "b", share: 0.25 });
  assert.deepEqual(swipeBetween(stops, 340), { leftId: "a", rightId: "b", share: 1 });
  assert.deepEqual(swipeBetween(stops, 510), { leftId: "b", rightId: "c", share: 0.5 });
  assert.deepEqual(swipeBetween(stops, 720), { leftId: "c", rightId: "d", share: 0.5 });
});

test("a row pulled past its ends, or with one card, is between nothing", () => {
  assert.equal(swipeBetween(stops, -12), null);
  assert.equal(swipeBetween(stops, 790), null);
  assert.equal(swipeBetween([{ id: "a", left: 0 }], 0), null);
  assert.equal(swipeBetween([], 40), null);
});

test("cards that share the end of the row never divide by nothing", () => {
  const swipe = swipeBetween(stops, 760);
  assert.deepEqual(swipe, { leftId: "c", rightId: "d", share: 1 });
});

test("the store tells its listeners of every move and of the end, once", () => {
  const swipe = createCardSwipe();
  let calls = 0;
  const stop = swipe.subscribe(() => (calls += 1));
  swipe.set(null);
  assert.equal(calls, 0, "no swipe to end");
  swipe.set({ leftId: "a", rightId: "b", share: 0.2 });
  swipe.set({ leftId: "a", rightId: "b", share: 0.4 });
  assert.equal(swipe.get().share, 0.4);
  swipe.set(null);
  swipe.set(null);
  assert.equal(calls, 3);
  stop();
  swipe.set({ leftId: "a", rightId: "b", share: 0.1 });
  assert.equal(calls, 3);
});

test("only a finger starts it, the stops are read once, and the end comes after the focus", () => {
  const row = read("../webapp/src/features/map/useFeedCardFocus.ts");
  assert.match(row, /const onTouchStart = useCallback\(\(\) => \{[\s\S]*?if \(!list \|\| reducedMotion\(\)\) return;[\s\S]*?swipeStops\.current = cardsOf\(list\)\.map/);
  assert.match(row, /if \(list && swipeStops\.current && !quiet\.current\) cardSwipe\.set\(swipeBetween\(swipeStops\.current, list\.scrollLeft\)\);/);
  assert.match(row, /focus\(!quiet\.current \|\| force, force\);\s+quiet\.current = false;\s+\/\/[^\n]*\n\s+swipeStops\.current = null;\s+cardSwipe\.set\(null\);/);
});

test("the pins take their size from the swipe, and the grown pin is the one that opens", () => {
  const marker = read("../webapp/src/features/map/useOpenSpotMarker.ts");
  assert.match(marker, /element\.classList\.toggle\("is-swiping", share !== null\);/);
  assert.match(marker, /if \(target && preview\?\.target\.key === target\.key\) \{[\s\S]*?open = preview;[\s\S]*?classList\.add\("is-open"\);/);
  assert.match(marker, /if \(!swipe\) \{\s+swipeOver = false;[\s\S]*?sync\(\);/);
  const styles = read("../webapp/src/styles/mapPreviews.css");
  assert.match(styles, /\.spot-open-pin\.is-swiping canvas,[^{]*\{\s+transform: scale\(calc\(1 \+ 0\.3 \* var\(--open-share, 0\)\)\);\s+transition: none;/);
  assert.ok(styles.indexOf(".spot-open-pin.is-swiping canvas") > styles.indexOf(".spot-open-pin.is-open canvas"), "the swipe's size wins over the open size");
  assert.match(styles, /\.spot-open-pin\.is-open canvas,[^{]*\{\s+transform: scale\(1\.3\);/);
});
