import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { matchTopics, topicSuggestions } = await import("../src/features/map/search/topicSearch.ts");
const { topicListParams } = await import("../src/features/map/search/useTopicCounts.ts");

const spot = (topicList) => ({ topicList });
const serverTag = (topic, postsCount) => ({ kind: "topic", id: `topic:${topic}`, topic, postsCount });
const rows = (list) => list.map((item) => [item.title, item.subtitle]);

test("the Events feed loaded one #pwr post; the row says what the list shows", () => {
  const loadedEvents = [spot(["impreza", "pwr"]), spot(["koncert"])];
  const topics = matchTopics(loadedEvents, "pwr");
  assert.deepEqual(topics, ["pwr"]);
  assert.deepEqual(rows(topicSuggestions(topics, new Map([["pwr", 18]]), "pl")), [["#pwr", "18 wpisów"]]);
});

test("server tags no loaded post carries are found too, the bigger first", () => {
  const topics = matchTopics([spot(["kampusowe"])], "#kamp", [serverTag("kampus", 9), { kind: "nearby", postsCount: 50 }]);
  assert.deepEqual(topics, ["kampus", "kampusowe"]);
});

test("a tag whose list is empty is dropped, one without an answer has no count", () => {
  const counts = new Map([["pwr", 0], ["kampus", null]]);
  assert.deepEqual(rows(topicSuggestions(["pwr", "kampus", "nauka"], counts, "en")), [["#kampus", ""], ["#nauka", ""]]);
});

test("the count asks the first page the tag's list asks for", () => {
  const scope = { area: null, currentUserId: "", hideOfficialPosts: false, position: null, readOnlyGuest: true };
  assert.deepEqual(topicListParams("pwr", scope), { lat: 51.1079, lng: 17.0617, topic: "pwr", limit: 80 });
  const zoomed = topicListParams("pwr", {
    ...scope,
    area: { center: [17.062, 51.113], radiusKm: 0.8 },
    hideOfficialPosts: true,
  });
  assert.deepEqual(zoomed, { lat: 51.113, lng: 17.062, radiusKm: 0.8, hideOfficial: true, topic: "pwr", limit: 80 });
});

test("web search counts tags from the server, the app and demo from the loaded posts", () => {
  const hook = readFileSync(new URL("../src/features/map/search/useSearchSuggestions.ts", import.meta.url), "utf8");
  assert.match(hook, /const countScope = demo \? null : topicListScope;/);
  assert.match(hook, /topicCounts\.pending \|\|/);
  const web = readFileSync(new URL("../webapp/src/features/map/controller/useSearchController.ts", import.meta.url), "utf8");
  assert.match(web, /area: feedArea, currentUserId, hideOfficialPosts, position: sharedPosition, readOnlyGuest/);
  assert.match(web, /topicListScope,/);
});
