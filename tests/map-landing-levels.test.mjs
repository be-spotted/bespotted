import assert from "node:assert/strict";
import { register } from "node:module";
import test, { mock } from "node:test";

register("./support/location-hook/loader.mjs", import.meta.url);

const { createRoot } = await import("./support/location-hook/react.mjs");
const { useFarLevels, useLevelLayouts, useLevelSource } = await import("../src/features/map/view/useLevelLayouts.ts");
const { mapView } = await import("../src/features/map/view/mapViewStore.ts");
const { useStackedSource } = await import("../src/features/map/view/pinDepth.ts");

const SCALE = { minZoom: 5.85, cityZoom: 10.36 };
const created = new Date(Date.now() - 60_000).toISOString();
const expires = new Date(Date.now() + 86_400_000).toISOString();
const spot = (id, latitude, longitude) => ({
  id,
  latitude,
  longitude,
  authorName: `Author ${id}`,
  caption: "Hello",
  createdAt: created,
  expiresAt: expires,
  repliesCount: 0,
  pinPictureUrl: `/uploads/${id}.pin.jpg?expires=1`,
});
// About 33 m apart in a column: at zoom 15.5 each pin covers the one north of it.
const posts = [spot("a", 51.1, 17.06), spot("b", 51.1003, 17.06), spot("c", 51.1006, 17.06), spot("e", 51.1009, 17.06), spot("d", 51.12, 17.1)];
const camera = { center: [17.06, 51.1], zoom: 15.5, bearing: 0 };
const size = { width: 390, height: 700 };
const levelsOf = (source) => source.map((each) => each.level);

// Counts the levels grouped, as the hook asks the layouts for them.
const wrapped = new WeakMap();
const counting = (layouts, asked) => {
  if (!wrapped.has(layouts)) wrapped.set(layouts, { posts: layouts.posts, get: (level) => (asked.push(level), layouts.get(level)), spread: (level) => layouts.spread(level) });
  return wrapped.get(layouts);
};

test("a pan's new posts group only the level shown and its neighbours", () => {
  let input = { spots: posts, places: [], overrides: [], cities: null, scale: SCALE };
  let level = "districts";
  const asked = [];
  const root = createRoot(() => {
    const layouts = useLevelLayouts(input);
    return useLevelSource(counting(layouts, asked), level, "pl", 0);
  });
  root.render();
  assert.deepEqual(levelsOf(root.out), ["areas", "districts", "hubs"]);
  assert.deepEqual(asked, ["areas", "districts", "hubs"]);

  // Coming near a far level groups it; the levels grouped for these posts stay.
  level = "hubs";
  root.render();
  assert.deepEqual(levelsOf(root.out), ["areas", "districts", "hubs", "inner"]);
  const held = root.out;
  level = "districts";
  root.render();
  assert.equal(root.out, held, "a switch to a level held sends no new data");

  // New posts: the levels near the one shown and nothing else.
  asked.length = 0;
  input = { ...input, spots: posts.slice(0, 3) };
  root.render();
  assert.deepEqual(levelsOf(root.out), ["areas", "districts", "hubs"]);
  assert.deepEqual(asked, ["areas", "districts", "hubs"]);
});

test("new posts that land with a level switch keep the level the copies start from", () => {
  let input = { spots: posts, places: [], overrides: [], cities: null, scale: SCALE };
  let level = "spots";
  const root = createRoot(() => useLevelSource(useLevelLayouts(input), level, "pl", 0));
  root.render();
  input = { ...input, spots: posts.slice(1) };
  level = "districts";
  root.render();
  assert.deepEqual(levelsOf(root.out), ["areas", "districts", "hubs", "spots"]);
});

const pinsOf = (data) => new Map(data.features.filter((f) => f.properties.level === "spots").map((f) => [f.properties.spotId, f.properties]));

test("pins behind others carry their stack as data, and a pin too deep shows its letter", () => {
  const input = { spots: posts, places: [], overrides: [], cities: null, scale: SCALE };
  let hidden = [];
  let view = camera;
  const root = createRoot(() => useStackedSource(useLevelSource(useLevelLayouts(input), "spots", "pl", 0), hidden, view, size));
  root.render();
  assert.deepEqual(root.out.depths.get("spots"), { behind: [["b"], ["c", "e"]], letters: ["e"] });
  const pins = pinsOf(root.out.data);
  assert.deepEqual(["a", "b", "c", "e", "d"].map((id) => pins.get(id).pinStack), [undefined, 1, 2, 2, undefined]);
  assert.ok(pins.get("c").pinPicture && pins.get("c").pinFrame);
  assert.equal(pins.get("e").pinPicture, undefined);
  assert.equal(pins.get("e").pinFrame, undefined);
  assert.ok(pins.get("e").pinImage);

  // The same overlaps where the map rests again: the same data.
  const data = root.out.data;
  view = { ...camera, center: [17.0601, 51.1] };
  root.render();
  assert.equal(root.out.data, data);

  // A hidden pin leaves the stacks; the ones behind it come forward.
  hidden = ["a"];
  root.render();
  const after = pinsOf(root.out.data);
  assert.deepEqual(["b", "c", "e"].map((id) => after.get(id).pinStack), [undefined, 1, 2]);
  assert.ok(after.get("e").pinPicture);
});

test("the far levels are grouped while the map rests, never while it moves", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const input = { spots: posts, places: [], overrides: [], cities: null, scale: SCALE };
    const asked = [];
    const root = createRoot(() => {
      const layouts = counting(useLevelLayouts(input), asked);
      useFarLevels(layouts, "inner");
      return layouts;
    });
    root.render();
    mapView.moveStarted(true);
    mock.timers.tick(1000);
    assert.deepEqual(asked, []);
    mapView.settled({ center: [17.06, 51.1], zoom: 15.5, bearing: 0, pitch: 0, bounds: [17, 51, 17.1, 51.2] }, true);
    mock.timers.tick(400);
    for (let step = 0; step < 6; step += 1) mock.timers.tick(0);
    assert.deepEqual(asked, ["inner", "hubs", "spots", "districts", "areas", "country"]);
  } finally {
    mapView.reset();
    mock.timers.reset();
  }
});
