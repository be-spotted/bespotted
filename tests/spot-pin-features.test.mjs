import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { SPOT_PIN_LIFE_STEPS, spotPinBadgeLabels, spotPinImageName, spotPinLook } = await import(
  "../src/features/map/spotPin.ts"
);
const { SPOT_PIN_SCALE, spotPinProperties } = await import("../src/features/map/spotPinFeatures.ts");
const { levelFeatures, spreadOfPins } = await import("../src/features/map/view/levelFeatures.ts");

// The pins of the spots level, where every post is its own pin.
const buildSpotFeatureCollection = (spots, at) => ({
  type: "FeatureCollection",
  features: levelFeatures("spots", { level: "spots", groups: [], pins: spots, groupOf: new Map() }, spreadOfPins(spots), "pl", at),
});
const { pinsUnderCard, placeOpenCard, placeSpotNotes, screenPointOf, spotNoteWidth } = await import(
  "../src/features/map/spotNotePlacement.ts"
);

const now = new Date(2026, 10, 6, 12, 0).getTime();
const spot = (fields = {}) => ({
  id: "a",
  latitude: 51.1,
  longitude: 17.06,
  caption: "kawa przed labami?",
  authorName: "Marta",
  createdAt: new Date(2026, 10, 6, 6).toISOString(),
  expiresAt: new Date(2026, 10, 6, 18).toISOString(),
  isAnonymous: false,
  isMeetup: false,
  meetupAt: null,
  repliesCount: 0,
  ...fields,
});

test("every image a pin can ask for is a generated file", () => {
  const sprites = readFileSync(new URL("../src/features/map/view/spotPinSprites.ts", import.meta.url), "utf8");
  const combos = [
    ["post", "initial"],
    ["post", "anonymous"],
    ["meetup", "time"],
    ["meetup", "initial"],
    ["meetup", "anonymous"],
  ];
  const names = [
    "spot-hub",
    ...spotPinBadgeLabels().map(([name]) => name),
    ...combos.flatMap(([kind, face]) => SPOT_PIN_LIFE_STEPS.map((life) => spotPinImageName(kind, face, life))),
  ];
  for (const name of names) {
    assert.ok(sprites.includes(`"${name}"`), `${name} is not listed`);
    assert.ok(existsSync(new URL(`../assets/map-pins/${name}@3x.png`, import.meta.url)), `${name} has no file`);
  }
});

test("a pin's life rounds up to an image that exists", () => {
  assert.equal(spotPinImageName("post", "initial", 75), "spot-pin-post-initial-80");
  assert.equal(spotPinImageName("post", "initial", 0), "spot-pin-post-initial-0");
  assert.equal(spotPinImageName("meetup", "time", 100), "spot-pin-meetup-time-100");
});

test("an anonymous pin carries no text from its author", () => {
  const { features } = buildSpotFeatureCollection([spot({ isAnonymous: true, authorName: "Marta" })], now);
  assert.equal(features[0].properties.pinText, "");
  assert.ok(!JSON.stringify(features[0].properties).includes("Marta"));
  assert.equal(features[0].properties.pinImage, "spot-pin-post-anonymous-50");
});

test("a pin with no replies has no badge property, one with replies has its image", () => {
  const [none, some] = buildSpotFeatureCollection(
    [spot(), spot({ id: "b", latitude: 52, repliesCount: 12 })],
    now,
  ).features;
  assert.equal("pinBadge" in none.properties, false);
  assert.equal(some.properties.pinBadge, "spot-badge-9plus");
});

test("the tip sits on the coordinate and text sits on the disk", () => {
  const look = spotPinLook(spot(), now);
  const { pinIconOffset, pinTextOffset, pinTextSize } = spotPinProperties(look, [0, 0]);
  assert.deepEqual(pinIconOffset, [0, 8]);
  assert.equal(pinTextOffset[0], 0);
  assert.ok(Math.abs(pinTextOffset[1] * pinTextSize + 40 * SPOT_PIN_SCALE) < 1e-9);
});

test("co-located posts spread out, and text and badge follow their pin", () => {
  const { features } = buildSpotFeatureCollection(
    [spot({ repliesCount: 2 }), spot({ id: "b", repliesCount: 2 })],
    now,
  );
  const [a, b] = features.map(({ properties }) => properties);
  assert.notEqual(a.pinIconOffset[0], b.pinIconOffset[0]);
  assert.ok(Math.abs(a.pinIconOffset[0] * SPOT_PIN_SCALE - a.pinTextOffset[0] * a.pinTextSize) < 1e-9);
  assert.ok(Math.abs(a.pinBadgeOffset[0] - 21 - a.pinIconOffset[0]) < 1e-9);
});

const size = { width: 400, height: 800 };
const camera = { center: [17.06, 51.1], zoom: 15, bearing: 0 };

test("the camera's center is the middle of the screen", () => {
  assert.deepEqual(screenPointOf([17.06, 51.1], camera, size), { x: 200, y: 400 });
});

test("east is to the right, and a rotated map turns it", () => {
  const east = screenPointOf([17.07, 51.1], camera, size);
  assert.ok(east.x > 200);
  assert.ok(Math.abs(east.y - 400) < 1e-6);
  const turned = screenPointOf([17.07, 51.1], { ...camera, bearing: 90 }, size);
  assert.ok(Math.abs(turned.x - 200) < 1e-6);
  assert.ok(turned.y < 400);
});

const notes = (spots, extra = {}) =>
  placeSpotNotes({
    camera,
    clusters: [],
    insets: { top: 100, right: 8, bottom: 100, left: 8 },
    meetupSoon: () => false,
    pinScale: SPOT_PIN_SCALE,
    size,
    spots,
    title: (item) => item.caption,
    userPosition: null,
    ...extra,
  });

test("a pin without a note text gets no note, and other notes keep clear of it", () => {
  const lone = spot({ id: "lone", latitude: 51.1, longitude: 17.06 });
  assert.equal(notes([lone], { title: () => null }).length, 0);
  const near = spot({ id: "near", latitude: 51.1001, longitude: 17.06 });
  const title = (item) => (item.id === "near" ? null : item.caption);
  assert.equal(notes([lone, near], { title }).length, 0);
});

test("a note goes on a pin with room, and not over another pin", () => {
  const lone = spot({ id: "lone", latitude: 51.1, longitude: 17.06 });
  assert.deepEqual(notes([lone]).map((item) => item.spot.id), ["lone"]);
  const near = spot({ id: "near", latitude: 51.1001, longitude: 17.06 });
  assert.equal(notes([lone, near]).length, 1);
});

test("a note stays out of the top of the screen and off the search bar", () => {
  const high = spot({ id: "high", latitude: 51.1 + 0.003, longitude: 17.06 });
  const { y } = screenPointOf([high.longitude, high.latitude], camera, size);
  assert.ok(y > 100 && y < 200, `pin at ${y}`);
  assert.deepEqual(notes([high]), []);
});

test("at most eight notes, because native views cost more", () => {
  const many = Array.from({ length: 30 }, (_, index) =>
    spot({
      id: `s${index}`,
      latitude: 51.1 + ((index % 6) - 3) * 0.0007,
      longitude: 17.06 + ((Math.floor(index / 6) % 5) - 2) * 0.0012,
    }),
  );
  assert.ok(notes(many).length <= 8);
});

test("note width grows with the text, up to a limit", () => {
  assert.ok(spotNoteWidth("krótko") < spotNoteWidth("dużo dłuższa notka"));
  assert.equal(spotNoteWidth("x".repeat(300)), 190);
});

const card = { width: 296, height: 100 };

test("a card sits under its pin when there is room", () => {
  const placed = placeOpenCard({ card, insets: { top: 100, bottom: 200 }, pinScale: SPOT_PIN_SCALE, size, tip: { x: 200, y: 300 } });
  assert.equal(placed.above, false);
  assert.equal(placed.shiftX, 0);
  assert.equal(placed.offsetY, 16);
  assert.equal(placed.box.top, 316);
});

test("a card goes over its pin when the feed leaves no room below", () => {
  const placed = placeOpenCard({ card, insets: { top: 100, bottom: 300 }, pinScale: SPOT_PIN_SCALE, size, tip: { x: 200, y: 450 } });
  assert.equal(placed.above, true);
  assert.ok(placed.box.bottom < 450 - 40);
  assert.ok(placed.offsetY < 0);
});

test("a card slides to stay on screen", () => {
  const placed = placeOpenCard({ card, insets: {}, pinScale: SPOT_PIN_SCALE, size, tip: { x: 60, y: 300 } });
  assert.equal(placed.box.left, 12);
});

test("a card never leaves a pin that went off screen", () => {
  const placed = placeOpenCard({ card, insets: {}, pinScale: SPOT_PIN_SCALE, size, tip: { x: -500, y: 300 } });
  assert.equal(placed.shiftX, 124);
  assert.ok(placed.box.right < 0);
});

test("a note follows a pin spread from its neighbour, and stays off an open card", () => {
  const lone = spot({ id: "lone" });
  assert.equal(notes([lone], { offsetOf: () => [0, 0] }).length, 1);
  assert.equal(
    notes([lone], { avoid: [{ x: 200, y: 300, halfWidth: 150, halfHeight: 80 }] }).length,
    0,
  );
});

test("a pin is under a card when its head overlaps it, wherever it was spread to", () => {
  const box = { left: 100, right: 300, top: 300, bottom: 420 };
  const under = (spots, offsetOf = () => [0, 0]) =>
    pinsUnderCard(spots, box, camera, size, SPOT_PIN_SCALE, offsetOf).map((item) => item.id);
  const center = spot({ id: "center" });
  assert.deepEqual(under([center]), ["center"]);
  assert.deepEqual(under([center], () => [0, -400]), []);
  assert.deepEqual(under([spot({ id: "far", latitude: 51.11 })]), []);
});
