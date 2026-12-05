import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { MAX_MOVING_MARKERS, planGroupTransition, transitionMarkersOf } = await import(
  "../src/features/map/groupTransitionPlan.ts"
);
const { spotLayout } = await import("../src/features/map/spotLayout.ts");

const at = (latitude, longitude) => ({ latitude, longitude, offset: [0, 0] });
const pin = (key, latitude, longitude) => ({ key, shape: "pin", ...at(latitude, longitude), members: [key] });
const square = (key, latitude, longitude, members) => ({ key, shape: "square", ...at(latitude, longitude), members });
const hub = (key, latitude, longitude, members) => ({ key, shape: "hub", ...at(latitude, longitude), members });

const summary = (plan) =>
  plan.motions.map((motion) => [
    motion.kind,
    motion.side,
    motion.marker.key,
    [motion.from.latitude, motion.from.longitude],
    [motion.to.latitude, motion.to.longitude],
  ]);

const group = square("free:a", 1, 1, ["a", "b", "c"]);
const pins = [pin("a", 1, 1), pin("b", 1.001, 1), pin("c", 1, 1.001)];

test("a split sends each child from the parent's anchor to its own and fades the parent in place", () => {
  const plan = planGroupTransition([group], pins);
  assert.equal(plan.mode, "move");
  assert.deepEqual(summary(plan), [
    ["split", "after", "a", [1, 1], [1, 1]],
    ["split", "after", "b", [1, 1], [1.001, 1]],
    ["split", "after", "c", [1, 1], [1, 1.001]],
    ["disappear", "before", "free:a", [1, 1], [1, 1]],
  ]);
});

test("a merge sends each child to the parent's anchor and fades the parent in", () => {
  const plan = planGroupTransition(pins, [group]);
  assert.equal(plan.mode, "move");
  assert.deepEqual(summary(plan), [
    ["appear", "after", "free:a", [1, 1], [1, 1]],
    ["merge", "before", "a", [1, 1], [1, 1]],
    ["merge", "before", "b", [1.001, 1], [1, 1]],
    ["merge", "before", "c", [1, 1.001], [1, 1]],
  ]);
});

test("a hub that splits into pins sends them out of the place", () => {
  const place = hub("place:park", 2, 2, ["a", "b"]);
  const plan = planGroupTransition([place], [pin("a", 2.001, 2), pin("b", 2, 2.001)]);
  assert.deepEqual(summary(plan).map(([kind, side, key, from]) => [kind, side, key, from]), [
    ["split", "after", "a", [2, 2]],
    ["split", "after", "b", [2, 2]],
    ["disappear", "before", "place:park", [2, 2]],
  ]);
});

test("unchanged markers do not move, also when a square changes level but keeps its anchor post", () => {
  const before = [square("area:a", 1, 1, ["a", "b", "c"]), pin("z", 3, 3)];
  const after = [square("district:a", 1, 1, ["a", "b", "c"]), pin("z", 3, 3)];
  assert.deepEqual(planGroupTransition(before, after), { mode: "none", motions: [] });
});

test("a count-only change moves nothing", () => {
  const grown = square("free:a", 1, 1, ["a", "b", "c", "new"]);
  assert.deepEqual(planGroupTransition([group], [grown]), { mode: "none", motions: [] });
  const shrunk = square("free:a", 1, 1, ["a", "b"]);
  assert.deepEqual(planGroupTransition([group], [shrunk]), { mode: "none", motions: [] });
});

test("a member pulled out of a kept group leaves from it, and the group stays", () => {
  const before = [group, pin("d", 1.002, 1)];
  const after = [square("free:a", 1, 1, ["a", "b"]), square("free:d", 1.002, 1, ["c", "d"])];
  const plan = planGroupTransition(before, after);
  assert.deepEqual(summary(plan), [
    ["appear", "after", "free:d", [1.002, 1], [1.002, 1]],
    ["merge", "before", "d", [1.002, 1], [1.002, 1]],
  ]);
});

test("the same posts under a square with a new anchor post slide across", () => {
  const plan = planGroupTransition([square("district:a", 1, 1, ["a", "b"])], [square("free:b", 1.001, 1, ["a", "b"])]);
  assert.deepEqual(summary(plan), [["move", "after", "free:b", [1, 1], [1.001, 1]]]);
});

test("posts with no related group fade in and out in place", () => {
  const plan = planGroupTransition([pin("gone", 1, 1)], [pin("new", 2, 2)]);
  assert.deepEqual(summary(plan), [
    ["appear", "after", "new", [2, 2], [2, 2]],
    ["disappear", "before", "gone", [1, 1], [1, 1]],
  ]);
});

test("a pin that moves within a fan of shared-spot pins slides to its new place", () => {
  const before = [{ ...pin("a", 1, 1), offset: [0, 0] }];
  const after = [{ ...pin("a", 1, 1), offset: [12, 0] }, { ...pin("b", 1, 1), offset: [-12, 0] }];
  const plan = planGroupTransition(before, after);
  assert.deepEqual(
    plan.motions.map((motion) => [motion.kind, motion.marker.key, motion.from.offset, motion.to.offset]),
    [
      ["move", "a", [0, 0], [12, 0]],
      ["appear", "b", [-12, 0], [-12, 0]],
    ],
  );
});

test("more than the cap of moving markers cross-fades in place", () => {
  // p0 sits on the parent's anchor, so it does not count as moving.
  const many = Array.from({ length: MAX_MOVING_MARKERS + 2 }, (_, index) => pin(`p${index}`, 1 + index / 1000, 1));
  const parent = square("free:p0", 1, 1, many.map((item) => item.key));
  const plan = planGroupTransition([parent], many);
  assert.equal(plan.mode, "fade");
  assert.ok(plan.motions.every((motion) => motion.from.latitude === motion.to.latitude));
  assert.equal(plan.motions.filter((motion) => motion.kind === "appear").length, many.length);
  assert.equal(plan.motions.filter((motion) => motion.kind === "disappear").length, 1);
  const atCap = many.slice(0, MAX_MOVING_MARKERS + 1);
  const capped = planGroupTransition([square("free:p0", 1, 1, atCap.map((item) => item.key))], atCap);
  assert.equal(capped.mode, "move");
});

test("motions out of sight are left out and do not count toward the cap", () => {
  const plan = planGroupTransition([group, pin("far", 9, 9)], [...pins, square("free:far", 9, 9, ["far", "x"])], (anchor) => anchor.latitude < 5);
  assert.deepEqual(plan.motions.map((motion) => motion.marker.key), ["a", "b", "c", "free:a"]);
  // Two groups of 20 that split: 40 moving pins in all, 20 of them in sight.
  const split = (name, latitude) => {
    const children = Array.from({ length: 20 }, (_, index) => pin(`${name}${index}`, latitude + (index + 1) / 1000, 1));
    return { parent: square(`free:${name}`, latitude, 1, children.map((item) => item.key)), children };
  };
  const near = split("n", 1);
  const far = split("f", 9);
  const all = planGroupTransition([near.parent, far.parent], [...near.children, ...far.children]);
  assert.equal(all.mode, "fade");
  const nearOnly = planGroupTransition([near.parent, far.parent], [...near.children, ...far.children], (anchor) => anchor.latitude < 5);
  assert.equal(nearOnly.mode, "move");
  assert.equal(nearOnly.motions.length, 21);
  assert.deepEqual(planGroupTransition([near.parent], near.children, () => false), { mode: "none", motions: [] });
});

test("real layouts: zooming from hubs to spots splits the groups and keeps the lone pins", () => {
  const spots = [
    { id: "e1", latitude: 51.1079, longitude: 17.0685 },
    { id: "e2", latitude: 51.10795, longitude: 17.0687 },
    { id: "e3", latitude: 51.1078, longitude: 17.0689 },
    { id: "far", latitude: 51.2, longitude: 17.3 },
  ];
  const layout = (level) => spotLayout({ level, spots, places: [], overrides: [], scale: { minZoom: 6, cityZoom: 10.36 } });
  const hubs = transitionMarkersOf(layout("hubs"));
  const pinsOnly = transitionMarkersOf(layout("spots"));
  const plan = planGroupTransition(hubs, pinsOnly);
  const kinds = plan.motions.map((motion) => `${motion.kind}:${motion.marker.key}`).sort();
  assert.deepEqual(kinds, ["disappear:free:e2", "split:e1", "split:e2", "split:e3"]);
  const back = planGroupTransition(pinsOnly, hubs);
  assert.deepEqual(back.motions.map((motion) => `${motion.kind}:${motion.marker.key}`).sort(), [
    "appear:free:e2",
    "merge:e1",
    "merge:e2",
    "merge:e3",
  ]);
});

test("a calm change cross-fades in place: nothing moves, the first draw fades in", () => {
  const split = planGroupTransition([group], pins, () => true, true);
  assert.equal(split.mode, "fade");
  assert.ok(split.motions.every((motion) => motion.from.latitude === motion.to.latitude && motion.from.longitude === motion.to.longitude));
  const first = planGroupTransition([], pins, () => true, true);
  assert.equal(first.mode, "fade");
  assert.deepEqual(first.motions.map((motion) => motion.kind), ["appear", "appear", "appear"]);
});

test("the map holds its first draw until its inputs are in and calms what the user did not cause", async () => {
  const { readFileSync } = await import("node:fs");
  const gate = readFileSync(new URL("../webapp/src/features/map/useCalmLayoutInputs.ts", import.meta.url), "utf8");
  assert.match(gate, /ready && tilesReady/);
  assert.match(gate, /FIRST_DRAW_AFTER_IDLE_MS = 500/);
  const layer = readFileSync(new URL("../webapp/src/features/map/MapLayerSection.tsx", import.meta.url), "utf8");
  assert.match(layer, /ready: ctx\.mapPostsReady && ctx\.placeHubOverridesReady && !ctx\.locationPending/);
  assert.match(layer, /placing: ctx\.placing, calm \}/);
});
