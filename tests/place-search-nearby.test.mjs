import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { nearbyPlacesFirst } = await import("../src/features/map/search/nearbyPlaces.ts");

const wroclaw = [17.0385, 51.1079];
const place = (title, coordinate) => ({ kind: "place", id: title, title, subtitle: "", coordinate });
const titles = (list) => list.map((item) => item.title);

test("places near the map lead in the geocoder's order, far ones follow nearest first", () => {
  const ranked = nearbyPlacesFirst(
    [
      place("Kampus Grunwaldzki", [17.06, 51.11]),
      place("Kampus Mundurowy, Kalisz", [18.09, 51.76]),
      place("Kampus Morasko, Poznań", [16.93, 52.47]),
      place("Kampus Piotrowo, Poznań", [16.95, 52.4]),
      place("Kampus Biskupin", [17.1, 51.1]),
    ],
    wroclaw,
  );
  assert.deepEqual(titles(ranked), [
    "Kampus Grunwaldzki",
    "Kampus Biskupin",
    "Kampus Mundurowy, Kalisz",
    "Kampus Piotrowo, Poznań",
    "Kampus Morasko, Poznań",
  ]);
});

test("with only far places, the nearest leads", () => {
  const ranked = nearbyPlacesFirst(
    [
      place("PWR, Poznań", [16.8865, 52.3808]),
      place("PWR Trans, Gniezno", [17.6488, 52.5403]),
      place("PW Raszka, Rzeczyce", [18.5544, 50.3611]),
    ],
    wroclaw,
  );
  assert.deepEqual(titles(ranked), ["PW Raszka, Rzeczyce", "PWR, Poznań", "PWR Trans, Gniezno"]);
});

test("suggestions and Enter both rank places from the visible map", () => {
  const hook = readFileSync(new URL("../src/features/map/search/usePlaceSearch.ts", import.meta.url), "utf8");
  assert.equal(hook.match(/nearbyPlacesFirst\(/g)?.length, 2);
  assert.match(hook, /nearbyPlacesFirst\(suggestions, readMapCenter\(center\)\)/);
});
