import assert from "node:assert/strict";
import test from "node:test";

import { placeSpotPreviews as placeWithShift } from "../src/features/map/spotPreviewPlacement.ts";

const placeSpotPreviews = (...args) => placeWithShift(...args).map((item) => item.id);

const viewport = { width: 800, height: 600 };
const size = { width: 200, height: 52, lift: 18 };

test("spots far apart all get a card, nearest to the center first", () => {
  const placed = placeSpotPreviews(
    [
      { id: "edge", x: 150, y: 500 },
      { id: "center", x: 400, y: 300 },
      { id: "right", x: 650, y: 150 },
    ],
    viewport,
    size,
  );
  assert.deepEqual(placed, ["center", "right", "edge"]);
});

test("a card never overlaps another card or hides another dot", () => {
  const placed = placeSpotPreviews(
    [
      { id: "a", x: 400, y: 300 },
      { id: "b", x: 430, y: 290 },
      { id: "c", x: 400, y: 260 },
    ],
    viewport,
    size,
  );
  assert.equal(placed.length, 1);
});

test("the selected spot and soon meetups win over nearer spots", () => {
  const placed = placeSpotPreviews(
    [
      { id: "near", x: 400, y: 300 },
      { id: "meetup", x: 440, y: 330, meetupSoon: true },
      { id: "picked", x: 380, y: 360, selected: true },
    ],
    viewport,
    size,
  );
  assert.equal(placed[0], "picked");
});

test("cards that would leave the visible map, or the panel inset, are skipped", () => {
  const candidates = [
    { id: "top", x: 400, y: 30 },
    { id: "under-panel", x: 720, y: 300 },
    { id: "ok", x: 300, y: 300 },
  ];
  assert.deepEqual(
    placeSpotPreviews(candidates, { ...viewport, right: 200 }, size),
    ["ok"],
  );
});

test("the card count is capped", () => {
  const candidates = Array.from({ length: 30 }, (_, index) => ({
    id: `s${index}`,
    x: 110 + (index % 3) * 260,
    y: 80 + Math.floor(index / 3) * 90,
  }));
  assert.ok(placeSpotPreviews(candidates, { width: 800, height: 1200 }, size, [], 4).length <= 4);
});

test("a card never covers your location or a cluster", () => {
  const candidates = [{ id: "a", x: 400, y: 300 }];
  assert.deepEqual(placeSpotPreviews(candidates, viewport, size, [{ x: 400, y: 250 }]), []);
  assert.deepEqual(placeSpotPreviews(candidates, viewport, size, [{ x: 400, y: 400 }]), ["a"]);
  assert.deepEqual(
    placeSpotPreviews(candidates, viewport, size, [{ x: 520, y: 260, radius: 30 }]),
    [],
  );
});

test("a card near the edge slides inward but keeps its pointer on the dot", () => {
  const [right] = placeWithShift([{ id: "r", x: 760, y: 300 }], viewport, size);
  assert.equal(right.shiftX, -60);
  const [left] = placeWithShift([{ id: "l", x: 30, y: 300 }], viewport, size);
  assert.equal(left.shiftX, 70);
  assert.deepEqual(placeWithShift([{ id: "far", x: 795, y: 300 }], viewport, size), []);
});

test("a box obstacle, like a hub name pill, keeps cards off its whole width", () => {
  const candidates = [{ id: "a", x: 400, y: 300 }];
  const pill = { x: 280, y: 255, halfWidth: 112, halfHeight: 22 };
  assert.deepEqual(placeSpotPreviews(candidates, viewport, size, [pill]), []);
  assert.deepEqual(placeSpotPreviews(candidates, viewport, size, [{ ...pill, y: 330 }]), ["a"]);
});

test("a short note fits where a full width one could not", () => {
  const candidates = [
    { id: "short", x: 300, y: 300, width: 60 },
    { id: "beside", x: 400, y: 300, width: 60 },
  ];
  assert.deepEqual(placeSpotPreviews(candidates, viewport, size).sort(), ["beside", "short"]);
  assert.deepEqual(
    placeSpotPreviews(
      candidates.map(({ id, x, y }) => ({ id, x, y })),
      viewport,
      size,
    ).length,
    1,
  );
});

test("a note's dot radius can match a bigger pin", () => {
  const candidates = [
    { id: "a", x: 400, y: 300 },
    { id: "b", x: 400, y: 225 },
  ];
  const tight = { width: 100, height: 26, lift: 30 };
  assert.deepEqual(placeSpotPreviews(candidates, viewport, tight).sort(), ["a", "b"]);
  assert.deepEqual(placeSpotPreviews(candidates, viewport, { ...tight, dotRadius: 40 }), ["b"]);
});
