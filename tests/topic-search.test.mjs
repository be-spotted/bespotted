import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { rankTopicSuggestions } = await import("../src/features/map/search/topicSearch.ts");
const { orderSearchSuggestions } = await import("../src/features/map/search/suggestionOrder.ts");

const spot = (topicList) => ({ topicList });
const spots = [
  spot(["pwr", "wydarzenie"]),
  spot(["pwr", "pwr"]),
  spot(["kampus", "pwr"]),
  spot(["nauka"]),
  spot(["uczelnia-pwr"]),
];

test("tag search finds tags with or without the hash", () => {
  const plain = rankTopicSuggestions(spots, "pwr", "en");
  assert.deepEqual(plain.map((item) => item.title), ["#pwr", "#uczelnia-pwr"]);
  assert.equal(plain[0].kind, "topic");
  assert.equal(plain[0].id, "topic:pwr");
  assert.equal(plain[0].subtitle, "3 posts");
  assert.deepEqual(rankTopicSuggestions(spots, "#pwr", "pl").map((item) => item.subtitle), ["3 wpisy", "1 wpis"]);
});

test("tag search ignores short queries and misses", () => {
  assert.deepEqual(rankTopicSuggestions(spots, "#p", "en"), []);
  assert.deepEqual(rankTopicSuggestions(spots, "sport", "en"), []);
});

test("tags come after hubs and before posts", () => {
  const ordered = orderSearchSuggestions(
    {
      profiles: [],
      hubs: [{ kind: "hub", id: "h" }],
      topics: [{ kind: "topic", id: "t" }],
      spots: [{ kind: "spot", id: "s" }],
      places: [],
    },
    10,
  );
  assert.deepEqual(ordered.map((item) => item.kind), ["hub", "topic", "spot"]);
});
