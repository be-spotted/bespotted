import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { COPY_SLOTS, FADE_IN_LAYER, FADE_OUT_LAYER, featureIndexOf, groupTransitOf } = await import(
  "../src/features/map/view/groupTransit.ts"
);
const { screenPointOf } = await import("../src/features/map/spotNotePlacement.ts");

const camera = { center: [17.03, 51.11], zoom: 15, bearing: 0 };
const size = { width: 400, height: 800 };
const durations = { move: 220, fade: 140 };

const spot = (id, longitude, latitude) => ({ id, latitude, longitude });
const group = (id, longitude, latitude, spots) => ({ id, kind: "free", place: null, latitude, longitude, spots });
const layoutOf = (level, pins, groups = []) => ({ level, pins, groups, groupOf: new Map() });

const featuresOf = (sides) =>
  featureIndexOf({
    type: "FeatureCollection",
    features: sides.flatMap(({ level, layout }) => [
      ...layout.pins.map((pin) => ({
        type: "Feature",
        id: `${level}|${pin.id}`,
        properties: { level, kind: "pin", spotId: pin.id },
        geometry: { type: "Point", coordinates: [pin.longitude, pin.latitude] },
      })),
      ...layout.groups.map((item) => ({
        type: "Feature",
        id: `${level}|${item.id}`,
        properties: { level, kind: "group", groupId: item.id },
        geometry: { type: "Point", coordinates: [item.longitude, item.latitude] },
      })),
    ]),
  });

const transit = (before, after, extra = {}) =>
  groupTransitOf({
    before,
    after,
    features: featuresOf([before, after]),
    camera,
    size,
    overlaid: new Set(),
    opacity: 1,
    durations,
    ...extra,
  });

const pins = [spot("a", 17.03, 51.11), spot("b", 17.031, 51.11), spot("c", 17.03, 51.111)];
const square = group("free:a", 17.0303, 51.1103, pins);
const grouped = { level: "areas", layout: layoutOf("areas", [], [square]), spread: undefined };
const apart = { level: "spots", layout: layoutOf("spots", pins), spread: undefined };

const layerOf = (result, key) => result.layers.find((motion) => motion.layer === key);
const copyOf = (result, id) => result.data.features.find((feature) => feature.properties.spotId === id || feature.properties.groupId === id);

test("a split sends each pin from its square's point to its own and fades the square out", () => {
  const result = transit(grouped, apart);
  assert.equal(result.duration, durations.move);
  assert.deepEqual(result.hiddenSpotIds.sort(), ["a", "b", "c"]);
  assert.deepEqual(result.hiddenGroupIds, []);
  const from = screenPointOf([square.longitude, square.latitude], camera, size);
  for (const pin of pins) {
    const copy = copyOf(result, pin.id);
    assert.deepEqual(copy.geometry.coordinates, [pin.longitude, pin.latitude]);
    const motion = layerOf(result, copy.properties.copyLayer);
    const to = screenPointOf([pin.longitude, pin.latitude], camera, size);
    assert.ok(Math.abs(motion.translate.from[0] - (from.x - to.x)) < 0.1);
    assert.ok(Math.abs(motion.translate.from[1] - (from.y - to.y)) < 0.1);
    assert.deepEqual(motion.translate.to, [0, 0]);
    assert.equal(motion.alpha.from, 0);
    assert.equal(motion.alpha.to, 1);
    assert.ok(motion.alpha.duration < durations.move);
  }
  const out = layerOf(result, FADE_OUT_LAYER);
  assert.equal(copyOf(result, square.id).properties.copyLayer, FADE_OUT_LAYER);
  assert.deepEqual([out.alpha.from, out.alpha.to], [1, 0]);
});

test("a merge sends each pin to its square's point, fading late, and fades the square in", () => {
  const result = transit(apart, grouped, { opacity: 0.7 });
  assert.deepEqual(result.hiddenSpotIds, []);
  assert.deepEqual(result.hiddenGroupIds, [square.id]);
  for (const pin of pins) {
    const copy = copyOf(result, pin.id);
    assert.deepEqual(copy.geometry.coordinates, [square.longitude, square.latitude]);
    const motion = layerOf(result, copy.properties.copyLayer);
    assert.deepEqual([motion.alpha.from, motion.alpha.to], [0.7, 0]);
    assert.ok(motion.alpha.delay > 0);
  }
  const fadeIn = layerOf(result, FADE_IN_LAYER);
  assert.deepEqual([fadeIn.alpha.from, fadeIn.alpha.to], [0, 0.7]);
});

test("a spread offset is carried by the translation, not the copy's point", () => {
  const spread = new Map([["a", [12, -4]]]);
  const result = transit(grouped, { ...apart, spread });
  const motion = layerOf(result, copyOf(result, "a").properties.copyLayer);
  assert.deepEqual(motion.translate.to, [0, 0]);
  const merged = transit({ ...apart, spread }, grouped);
  const back = layerOf(merged, copyOf(merged, "a").properties.copyLayer);
  assert.deepEqual(back.translate.to, [-12, 4]);
});

test("a post shown by a view over the map gets no copy and stays as it is", () => {
  const result = transit(grouped, apart, { overlaid: new Set(["b"]) });
  assert.equal(copyOf(result, "b"), undefined);
  assert.ok(!result.hiddenSpotIds.includes("b"));
});

test("nothing in sight, or nothing before, needs no copies", () => {
  const far = { ...camera, center: [20, 52] };
  assert.equal(transit(grouped, apart, { camera: far }), null);
  const empty = { level: "areas", layout: layoutOf("areas", []), spread: undefined };
  assert.equal(transit(empty, apart), null);
});

test("past the slots, everything cross-fades in place", () => {
  const many = Array.from({ length: COPY_SLOTS + 5 }, (_, index) => spot(`p${index}`, 17.03 + index * 0.0002, 51.11));
  const big = { level: "areas", layout: layoutOf("areas", [], [group("free:p0", 17.031, 51.11, many)]), spread: undefined };
  const spread = { level: "spots", layout: layoutOf("spots", many), spread: undefined };
  const result = transit(big, spread);
  assert.equal(result.duration, durations.fade);
  assert.deepEqual(result.layers.map((motion) => motion.layer).sort(), [FADE_IN_LAYER, FADE_OUT_LAYER]);
  assert.equal(result.hiddenSpotIds.length, many.length);
});
