import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// The fade math lives beside the component; mirror it here so the test needs no React Native.
const FADE = 24;
const fade = (content, y, view) => Math.max(0, Math.min(FADE, content - y - view)) / FADE;

test("the search list fades its last 24px while more rows wait below (web PR 745)", () => {
  const panel = read("src/features/map/search/SearchPanel.tsx");
  assert.match(panel, /export const SEARCH_FADE = 24;/);
  assert.match(panel, /Math\.max\(0, Math\.min\(SEARCH_FADE, contentHeight - scrollY - viewHeight\)\) \/ SEARCH_FADE/);
  assert.match(panel, /linear-gradient\(to bottom, transparent, \$\{colors\.surfaceRaised\}\)/);
  assert.equal(fade(300, 0, 372), 0, "nothing to scroll, no fade");
  assert.equal(fade(600, 0, 372), 1);
  assert.equal(fade(600, 216, 372), 0.5);
  assert.equal(fade(600, 228, 372), 0, "scrolled to the end, no fade");
  assert.match(read("src/features/map/search/SearchSuggestionList.tsx"), /<SearchPanel maxHeight=/);
  assert.match(read("src/features/map/search/RecentSearchList.tsx"), /<SearchPanel head=\{head\}/);
});

test("the app's tag rows count the list the tag opens (web PR 768)", () => {
  const hook = read("src/features/map/search/useMapSearchSuggestions.ts");
  assert.match(
    hook,
    /\(\{ area: feedArea, currentUserId, hideOfficialPosts, position: feedPosition, readOnlyGuest \}\)/,
  );
  assert.match(hook, /topicListScope,/);
  // The feed asks with the same values (useSpotFeed into useFeedLoader).
  const feed = read("src/features/map/feed/useSpotFeed.ts");
  // A map area's list does not use the position: the feed leaves it out then.
  assert.match(feed, /position: placeList \? null : feedPosition,/);
  assert.match(feed, /feedArea: area\.feedArea,\n\s+clearFeedArea/);
  assert.match(read("src/features/map/feed/useFeedLoader.ts"), /area: activeFeedArea,/);
});

test("the search key on the keyboard runs the search", () => {
  const section = read("src/features/map/view/SearchSection.tsx");
  assert.match(section, /returnKeyType="search"/);
  assert.match(section, /onSubmitEditing=\{submitSearch\}/);
});

const { mapHubs, namedHubsOf } = await import("../src/features/map/search/mapHubs.ts");
const { hubSearchCandidates } = await import("../src/features/map/search/hubSearch.ts");
const { searchListOf } = await import("../src/features/map/search/searchReturn.ts");

const group = (id, name, spotIds) => ({
  id,
  kind: "place",
  place: name ? { id, name, green: false, latitude: 51.1, longitude: 17.03 } : null,
  latitude: 51.1,
  longitude: 17.03,
  spots: spotIds.map((spotId) => ({ id: spotId })),
});
const layoutOf = (groups) => ({ groups, pins: [], groupOf: new Map() });

test("the map hands its shown level's groups to search (device test 3, H05)", () => {
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /useEffect\(\(\) => mapHubs\.set\(shownLevel, shownLayout\), \[shownLayout, shownLevel\]\)/);
});

test("search finds the hubs of the level the map shows, with their counts (device test 3, H05)", () => {
  const pwr = group("place:custom:pwr", "PWR", ["a", "b", "c"]);
  let changes = 0;
  const stop = mapHubs.subscribe(() => (changes += 1));
  const layout = layoutOf([pwr, group("cluster:1", null, ["d", "e"])]);
  mapHubs.set("hubs", layout);
  mapHubs.set("hubs", layout);
  assert.equal(changes, 1, "the same layout renders nothing");
  const [row, ...rest] = hubSearchCandidates(namedHubsOf(mapHubs.get()), [], "pl");
  assert.equal(rest.length, 0, "a square without a name is no place to search for");
  assert.equal(row.title, "PWR");
  assert.equal(row.subtitle, "3 wpisy");
  assert.equal(mapHubs.find(row.id), pwr);
  assert.equal(mapHubs.find("cluster:1"), null);
  mapHubs.set("country", layout);
  assert.deepEqual(mapHubs.get(), [], "city squares are no places");
  mapHubs.set("spots", undefined);
  assert.equal(changes, 2);
  stop();
});

test("a closed search never renders for the map's hubs", () => {
  assert.match(read("src/features/map/search/mapHubs.ts"), /active \? mapHubs\.get : noGroups/);
  assert.match(read("src/features/map/search/useMapSearchSuggestions.ts"), /useMapHubGroups\(searchFullscreenOpen\)/);
});

test("a picked hub opens the map's own place panel, which the screen has by then", () => {
  assert.match(read("src/features/map/search/useMapSearchSelection.ts"), /if \(group\) openSpotGroup\(group\);/);
  const screen = read("src/features/map/MapScreen.tsx");
  const at = (text) => {
    const index = screen.indexOf(text);
    assert.ok(index > 0, text);
    return index;
  };
  assert.ok(at("useMapCountry({") < at("useMapSearchSelection(ctx"));
  assert.ok(at("useMapSearchSelection(ctx") < at("useSearchListReturn(ctx"));
  assert.ok(at("useSearchListReturn(ctx") < at("useMapLayerBack(ctx"));
});

test("Back returns to search from a tag's list and from a place with posts, as on the web", () => {
  assert.deepEqual(searchListOf({ kind: "topic", topic: "pwr" }), { kind: "topic", id: "topic:pwr" });
  assert.deepEqual(searchListOf({ kind: "hub", id: "place:x", spots: [{}] }), { kind: "hub", id: "place:x" });
  assert.equal(searchListOf({ kind: "hub", id: "override:x", spots: [] }), null);
  for (const kind of ["place", "spot", "profile"]) assert.equal(searchListOf({ kind }), null, kind);
  assert.match(read("webapp/src/features/map/controller/useSearchReturn.ts"), /searchListOf\(suggestion\)/);
});
