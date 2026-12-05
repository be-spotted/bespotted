import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { citiesInOrder, cityCountsLine } = await import("../src/features/map/countryPanel.ts");

const city = (name, latitude, longitude, count = 1, eventsToday = 0, eventsWeek = 0) => ({
  name, latitude, longitude, count, eventsToday, eventsWeek, newest: null,
});
const cities = [
  city("Kraków", 50.0647, 19.945),
  city("Wrocław", 51.1079, 17.0385),
  city("Gdańsk", 54.352, 18.6466),
  city("Opole", 50.6751, 17.9213, 0),
  city("Warszawa", 52.2297, 21.0122),
];
const names = (list) => list.map((item) => item.name);

test("the person's own city leads, then the nearest; cities without posts are left out", () => {
  assert.deepEqual(names(citiesInOrder(cities, [19.94, 50.06])), ["Kraków", "Wrocław", "Warszawa", "Gdańsk"]);
  assert.deepEqual(names(citiesInOrder(cities, [21.0, 52.2])), ["Warszawa", "Kraków", "Gdańsk", "Wrocław"]);
  // Without a position the launch campus in Wrocław is the anchor.
  assert.deepEqual(names(citiesInOrder(cities, [17.0617, 51.1079]))[0], "Wrocław");
});

test("never ordered by how many posts a city has", () => {
  const busy = [city("Warszawa", 52.2297, 21.0122, 500), city("Wrocław", 51.1079, 17.0385, 1)];
  assert.deepEqual(names(citiesInOrder(busy, [17.0617, 51.1079])), ["Wrocław", "Warszawa"]);
});

test("counts in natural Polish and English, events only when above zero", () => {
  assert.equal(cityCountsLine(city("A", 0, 0, 1), "pl"), "1 wpis");
  // The same cap as the city's square, so the two never disagree.
  assert.equal(cityCountsLine(city("A", 0, 0, 100), "pl"), "100 wpisów");
  assert.equal(cityCountsLine(city("A", 0, 0, 1340), "en"), "999+ posts");
  assert.equal(cityCountsLine(city("A", 0, 0, 3), "pl"), "3 wpisy");
  assert.equal(cityCountsLine(city("A", 0, 0, 12), "pl"), "12 wpisów");
  assert.equal(cityCountsLine(city("A", 0, 0, 22, 2, 2), "pl"), "22 wpisy · 2 wydarzenia dziś");
  assert.equal(cityCountsLine(city("A", 0, 0, 5, 1, 5), "pl"), "5 wpisów · 1 wydarzenie dziś · 5 w tym tygodniu");
  assert.equal(cityCountsLine(city("A", 0, 0, 5, 0, 12), "pl"), "5 wpisów · 12 wydarzeń w tym tygodniu");
  assert.equal(cityCountsLine(city("A", 0, 0, 1, 1, 1), "en"), "1 post · 1 event today");
  assert.equal(cityCountsLine(city("A", 0, 0, 4, 0, 2), "en"), "4 posts · 2 events this week");
});
