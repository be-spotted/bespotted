import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { hubSearchCandidates, rankHubSuggestions } = await import(
  "../src/features/map/search/hubSearch.ts"
);
const { orderSearchSuggestions } = await import("../src/features/map/search/suggestionOrder.ts");

const place = (id, name, fields = {}) => ({ id, name, green: false, latitude: 51.1, longitude: 17.03, ...fields });
const hub = (id, name, spotIds, fields) => ({
  id: `place:${id}`,
  place: place(id, name, fields),
  spots: spotIds.map((spotId) => ({ id: spotId })),
});
const override = (id, kind, name, fields = {}) => ({
  id,
  kind,
  name,
  sourceName: null,
  latitude: 51.11,
  longitude: 17.04,
  radiusMeters: kind === "custom" ? 120 : null,
  ...fields,
});
const candidate = (title, spots = 0) => ({
  kind: "hub",
  id: title,
  title,
  subtitle: "",
  coordinate: [17, 51],
  spots: Array.from({ length: spots }, (_, index) => ({ id: `${title}-${index}` })),
});
const titles = (list) => list.map((item) => item.title);

test("built hubs and admin places are both candidates, each once", () => {
  const candidates = hubSearchCandidates(
    [hub("mall", "Galeria Dominikańska", ["a", "b"], { overrideId: "c1" })],
    [
      override("c1", "custom", "Galeria Dominikańska"),
      override("c2", "custom", "Wydział Chemii"),
      override("r1", "rename", "Hallerówka"),
      override("h1", "hidden", null),
      override("c3", "custom", "Bez zasięgu", { radiusMeters: null }),
    ],
    "pl",
  );
  assert.deepEqual(titles(candidates), ["Galeria Dominikańska", "Wydział Chemii", "Hallerówka"]);
  assert.equal(candidates[0].id, "place:mall");
  assert.equal(candidates[0].subtitle, "2 wpisy");
  assert.equal(candidates[0].spots.length, 2);
  assert.deepEqual(candidates[1].coordinate, [17.04, 51.11]);
  assert.deepEqual(candidates[1].spots, []);
});

test("hub names match without case or Polish letters", () => {
  const candidates = [candidate("Galeria Dominikańska"), candidate("Łódzka Kawiarnia")];
  assert.deepEqual(titles(rankHubSuggestions(candidates, "DOMINIKANSKA")), ["Galeria Dominikańska"]);
  assert.deepEqual(titles(rankHubSuggestions(candidates, "lodz")), ["Łódzka Kawiarnia"]);
  assert.deepEqual(titles(rankHubSuggestions(candidates, "galeria domi")), ["Galeria Dominikańska"]);
  assert.deepEqual(rankHubSuggestions(candidates, "xyz"), []);
});

test("name starts come first, then word starts, then other matches", () => {
  const candidates = [candidate("Skwer Parkowy"), candidate("Sparkasse"), candidate("Park Południowy")];
  assert.deepEqual(titles(rankHubSuggestions(candidates, "park")), [
    "Park Południowy",
    "Skwer Parkowy",
    "Sparkasse",
  ]);
});

test("among equal matches the hub with more posts comes first", () => {
  const candidates = [candidate("Park A", 0), candidate("Park B", 3)];
  assert.deepEqual(titles(rankHubSuggestions(candidates, "park")), ["Park B", "Park A"]);
});

test("a one letter query or a long match list stays short", () => {
  const candidates = Array.from({ length: 9 }, (_, index) => candidate(`Park ${index}`));
  assert.deepEqual(rankHubSuggestions(candidates, "p"), []);
  assert.equal(rankHubSuggestions(candidates, "park").length, 5);
});

const items = (kind, count) =>
  Array.from({ length: count }, (_, index) => ({
    kind,
    id: `${kind}${index}`,
    title: `${kind} ${index}`,
    subtitle: "",
    coordinate: [17 + index / 100, 51.1],
  }));
const kinds = (list) => list.map((item) => item.kind);

test("results go people, hubs, posts, then map places", () => {
  const ordered = orderSearchSuggestions(
    { profiles: items("profile", 1), hubs: items("hub", 1), spots: items("spot", 1), places: items("place", 1) },
    20,
    3,
  );
  assert.deepEqual(kinds(ordered), ["profile", "hub", "spot", "place"]);
});

test("a long list of posts leaves the reserved slots to map places", () => {
  const ordered = orderSearchSuggestions(
    { profiles: items("profile", 2), hubs: items("hub", 2), spots: items("spot", 30), places: items("place", 5) },
    20,
    3,
  );
  assert.equal(ordered.length, 20);
  assert.deepEqual(kinds(ordered).slice(0, 4), ["profile", "profile", "hub", "hub"]);
  assert.equal(kinds(ordered).filter((kind) => kind === "spot").length, 13);
  assert.deepEqual(kinds(ordered).slice(-3), ["place", "place", "place"]);
});

test("unused place slots go to posts, and spare room to more places", () => {
  const fewPlaces = orderSearchSuggestions(
    { profiles: [], hubs: [], spots: items("spot", 30), places: items("place", 1) },
    20,
    3,
  );
  assert.equal(kinds(fewPlaces).filter((kind) => kind === "spot").length, 19);
  const fewPosts = orderSearchSuggestions(
    { profiles: [], hubs: [], spots: items("spot", 2), places: items("place", 30) },
    20,
    3,
  );
  assert.equal(kinds(fewPosts).filter((kind) => kind === "place").length, 18);
});

test("without a reservation posts can fill the whole list", () => {
  const ordered = orderSearchSuggestions(
    { profiles: [], hubs: [], spots: items("spot", 30), places: items("place", 5) },
    20,
  );
  assert.deepEqual(new Set(kinds(ordered)), new Set(["spot"]));
});

test("a map place that is one of our own places shows once, as ours, with the map's line", () => {
  const own = { kind: "hub", id: "override:1", title: "Rynek", subtitle: "", coordinate: [17.0318, 51.11], spots: [] };
  const twin = { kind: "place", id: "place-W-1", title: "Rynek", subtitle: "Stare Miasto · Wrocław", coordinate: [17.0307, 51.11] };
  const stop = { kind: "place", id: "place-N-2", title: "Rynek", subtitle: "Kazimierza Wielkiego · Stare Miasto · Wrocław", coordinate: [17.0267, 51.1098] };
  const ordered = orderSearchSuggestions({ profiles: [], hubs: [own], spots: [], places: [twin, stop] }, 20, 3);
  assert.deepEqual(
    ordered.map((item) => [item.id, item.subtitle]),
    [
      ["override:1", "Stare Miasto · Wrocław"],
      ["place-N-2", "Kazimierza Wielkiego · Stare Miasto · Wrocław"],
    ],
  );
});
