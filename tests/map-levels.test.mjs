import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { groupOpenZoom, levelForZoom, levelReferenceZoom, nextLevel } = await import(
  "../src/features/map/mapLevels.ts"
);

const walk = (zooms, start = null) => {
  let level = start;
  return zooms.map((zoom) => (level = levelForZoom(zoom, level)));
};

test("without a previous level the plain boundaries apply", () => {
  assert.equal(levelForZoom(9, null), "country");
  assert.equal(levelForZoom(10, null), "areas");
  assert.equal(levelForZoom(12.49, null), "areas");
  assert.equal(levelForZoom(12.5, null), "districts");
  assert.equal(levelForZoom(13.99, null), "districts");
  assert.equal(levelForZoom(14, null), "hubs");
  assert.equal(levelForZoom(14.99, null), "hubs");
  assert.equal(levelForZoom(15, null), "inner");
  assert.equal(levelForZoom(15.99, null), "inner");
  assert.equal(levelForZoom(16, null), "spots");
  assert.equal(levelForZoom(18, null), "spots");
});

test("going in, a level starts exactly at its boundary", () => {
  assert.deepEqual(walk([12, 12.49, 12.5, 13.9, 14, 14.9, 15, 15.9, 16]), [
    "areas",
    "areas",
    "districts",
    "districts",
    "hubs",
    "hubs",
    "inner",
    "inner",
    "spots",
  ]);
});

test("going out, a level is left only 0.3 below its boundary", () => {
  assert.deepEqual(walk([16.5, 15.9, 15.71, 15.69], null), ["spots", "spots", "spots", "inner"]);
  assert.deepEqual(walk([15.5, 14.9, 14.71, 14.69]), ["inner", "inner", "inner", "hubs"]);
  assert.deepEqual(walk([14.5, 13.9, 13.71, 13.69]), ["hubs", "hubs", "hubs", "districts"]);
  assert.deepEqual(walk([13, 12.4, 12.21, 12.19]), ["districts", "districts", "districts", "areas"]);
});

test("wiggling around a boundary switches once", () => {
  const levels = walk([13.9, 14.01, 13.95, 14.05, 13.8, 14.1, 13.75, 13.9]);
  assert.deepEqual(levels, ["districts", "hubs", "hubs", "hubs", "hubs", "hubs", "hubs", "hubs"]);
  const far = walk([12.4, 12.55, 12.45, 12.3, 12.6, 12.25]);
  assert.deepEqual(far, ["areas", "districts", "districts", "districts", "districts", "districts"]);
  const out = walk([16.1, 15.8, 16.05, 15.75, 16, 15.72], null);
  assert.deepEqual(out, ["spots", "spots", "spots", "spots", "spots", "spots"]);
});

test("the country level ends where a city starts to fill the view", () => {
  assert.equal(levelForZoom(5, null), "country");
  assert.equal(levelForZoom(9.99, null), "country");
  assert.equal(levelForZoom(10, null), "areas");
  assert.deepEqual(walk([6, 9.9, 10, 9.8, 9.71, 9.69, 10]), [
    "country",
    "country",
    "areas",
    "areas",
    "areas",
    "country",
    "areas",
  ]);
  assert.equal(levelForZoom(5, "spots"), "country");
  assert.equal(levelForZoom(16, "country"), "spots");
});

test("a jump across several levels lands on the right one", () => {
  assert.equal(levelForZoom(12, "spots"), "areas");
  assert.equal(levelForZoom(13, "spots"), "districts");
  assert.equal(levelForZoom(13.8, "spots"), "hubs");
  assert.equal(levelForZoom(14.8, "spots"), "inner");
  assert.equal(levelForZoom(15.5, "hubs"), "inner");
  assert.equal(levelForZoom(17, "areas"), "spots");
});

test("reference zooms and open zooms", () => {
  const desktop = { minZoom: 5.9, cityZoom: 10.36 };
  const phone = { minZoom: 4.8, cityZoom: 9.32 };
  assert.equal(levelReferenceZoom("country", desktop), 5.9);
  assert.equal(levelReferenceZoom("country", phone), 4.8);
  assert.equal(levelReferenceZoom("areas", desktop), 10.36);
  assert.equal(levelReferenceZoom("areas", phone), 10);
  assert.equal(levelReferenceZoom("districts", desktop), 13);
  assert.equal(levelReferenceZoom("hubs", desktop), 14);
  assert.equal(levelReferenceZoom("inner", desktop), 15);
  assert.equal(nextLevel("country"), "areas");
  assert.equal(nextLevel("areas"), "districts");
  assert.equal(nextLevel("districts"), "hubs");
  assert.equal(nextLevel("hubs"), "inner");
  assert.equal(nextLevel("inner"), "spots");
  assert.equal(nextLevel("spots"), null);
  assert.equal(groupOpenZoom("country"), 10.2);
  assert.equal(groupOpenZoom("areas"), 12.7);
  assert.equal(groupOpenZoom("districts"), 14.2);
  assert.equal(groupOpenZoom("hubs"), 15.2);
  assert.equal(groupOpenZoom("inner"), 16.2);
});

test("a group that stands unchanged in the next level opens past it", () => {
  assert.equal(groupOpenZoom("hubs", (level) => level === "inner"), 16.2);
  assert.equal(groupOpenZoom("districts", (level) => level === "hubs"), 15.2);
  assert.equal(groupOpenZoom("districts", () => true), 16.2);
  assert.equal(groupOpenZoom("inner", () => true), 16.2);
});
