import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { layoutCoLocatedSpots, SPOT_CLUSTER_MAX_ZOOM, SPOT_RICH_MARKER_MIN_ZOOM } = await import(
  "../src/features/map/spotLocationLayout.ts"
);

const spot = (id, latitude, longitude) => ({ id, latitude, longitude });

test("two posts in the same place receive a count and separate stable offsets", () => {
  const first = spot("a", 51.7592, 19.456);
  const second = spot("b", 51.75922, 19.45602);
  const [layoutA, layoutB] = layoutCoLocatedSpots([first, second]);

  assert.equal(layoutA.groupSize, 2);
  assert.equal(layoutB.groupSize, 2);
  assert.equal([layoutA, layoutB].filter((item) => item.showGroupCount).length, 1);
  assert.notDeepEqual(layoutA.offset, layoutB.offset);

  const reversed = layoutCoLocatedSpots([second, first]);
  assert.deepEqual(
    reversed.find((item) => item.spot.id === "a")?.offset,
    layoutA.offset,
  );
});

test("posts at visibly different places remain independent pins", () => {
  const layout = layoutCoLocatedSpots([
    spot("a", 51.7592, 19.456),
    spot("b", 51.7602, 19.456),
  ]);

  assert.deepEqual(
    layout.map((item) => ({ groupSize: item.groupSize, offset: item.offset })),
    [
      { groupSize: 1, offset: [0, 0] },
      { groupSize: 1, offset: [0, 0] },
    ],
  );
});

test("cluster and rich marker zoom ranges meet at one boundary", () => {
  assert.equal(SPOT_RICH_MARKER_MIN_ZOOM, SPOT_CLUSTER_MAX_ZOOM + 1);
});

test("web: pins in the same place fan out like in the app", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  assert.match(read("src/features/map/pinSpread.ts"), /layoutCoLocatedSpots\(spots\)/);
  // The map turns array properties into strings, so ["get", "pinOffset"] fell
  // back to no offset. Each pin carries a number that picks its offset.
  const layers = read("webapp/src/features/map/mapLayers.ts");
  assert.match(layers, /"icon-offset": pinOffsetExpression\(data\.pinOffsets\)/);
  assert.match(layers, /\["get", "pinSlot"\]/);
  assert.doesNotMatch(layers, /\["get", "pinOffset"\]/);
  for (const file of ["useOpenSpotMarker.ts", "useSpotNotes.ts"]) {
    assert.match(read(`webapp/src/features/map/${file}`), /pinShift\(/);
  }
});

test("posts are grouped as if each was measured against every other", () => {
  // The old rule, measured pair by pair, on a scatter of posts a few meters apart.
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const spots = Array.from({ length: 220 }, (_, index) =>
    spot(`p${String(index).padStart(3, "0")}`, 51.1 + random() * 0.004, 17.03 + random() * 0.006),
  );
  const radians = (value) => (value * Math.PI) / 180;
  const meters = (a, b) => {
    const h =
      Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
      Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
    return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
  };
  const group = spots.map((_, index) => index);
  for (let round = 0; round < spots.length; round += 1) {
    let changed = false;
    spots.forEach((a, i) =>
      spots.forEach((b, j) => {
        if (meters(a, b) > 28 || group[i] === group[j]) return;
        group[i] = group[j] = Math.min(group[i], group[j]);
        changed = true;
      }),
    );
    if (!changed) break;
  }
  const sizes = group.map((id) => group.filter((other) => other === id).length);
  const layout = layoutCoLocatedSpots(spots);
  assert.deepEqual(layout.map((item) => item.groupSize), sizes);
  assert.ok(sizes.some((size) => size > 2));
});
