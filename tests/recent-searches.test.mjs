import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { parseRecentSearches, RECENT_SEARCH_LIMIT, RECENT_SEARCHES_STORE, withRecentSearch, withoutRecentSearch } =
  await import("../src/features/map/search/recentSearches.ts");

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("a search moves to the top once, ignoring case and spaces, up to the limit", () => {
  let list = [];
  for (const query of ["rynek", "pwr", " Rynek  ", "", "a", "b", "c", "d"]) list = withRecentSearch(list, query);
  assert.equal(list.length, RECENT_SEARCH_LIMIT);
  assert.deepEqual(list, ["d", "c", "b", "a", "Rynek"]);
  assert.deepEqual(withoutRecentSearch(list, "rynek"), ["d", "c", "b", "a"]);
});

test("a broken or foreign stored value reads as no recent searches", () => {
  assert.deepEqual(parseRecentSearches(null), []);
  assert.deepEqual(parseRecentSearches("{"), []);
  assert.deepEqual(parseRecentSearches('{"a":1}'), []);
  assert.deepEqual(parseRecentSearches('["pwr", 3, " ", "rynek"]'), ["pwr", "rynek"]);
});

test("recent searches stay on the device and go with sign-out", () => {
  assert.match(read("../src/features/map/account/accountCaches.ts"), /RECENT_SEARCHES_STORE,/);
  const hook = read("../webapp/src/features/map/useRecentSearches.ts");
  assert.match(hook, /window\.localStorage\.setItem\(RECENT_SEARCHES_STORE/);
  assert.doesNotMatch(hook, /api\.|fetch\(/);
  assert.equal(RECENT_SEARCHES_STORE, "bespotted.search.recent.v1");
});

test("every place in search has one pin", () => {
  const list = read("../webapp/src/features/map/SearchSuggestionList.tsx");
  assert.match(list, /hub: mdiMapMarkerOutline,/);
  assert.match(list, /place: mdiMapMarkerOutline,/);
});

test("the app keeps recent searches on its own storage under the same key", () => {
  const hook = read("../src/features/map/search/useRecentSearches.ts");
  assert.match(hook, /AsyncStorage\.setItem\(RECENT_SEARCHES_STORE/);
  assert.match(hook, /AsyncStorage\.getItem\(RECENT_SEARCHES_STORE\)/);
  assert.doesNotMatch(hook, /api\.|fetch\(/);
  const section = read("../src/features/map/view/SearchSection.tsx");
  assert.match(section, /const showRecents = !trimmed && recents\.recent\.length > 0;/);
  assert.match(section, /const select = \(suggestion: SearchSuggestion\) => \{\s*recents\.remember\(trimmed\);/);
  assert.match(section, /recents\.remember\(trimmed\);\s*closeKeyboard\(\);\s*ctx\.snapFeedSheet\("peek"\);\s*void ctx\.searchPlace\(\);/);
  assert.match(section, /<RecentSearchList[\s\S]*?onPick=\{fillRecent\}/);
  const list = read("../src/features/map/search/RecentSearchList.tsx");
  assert.match(list, /copy\.recentTitle/);
  assert.match(list, /copy\.recentClear/);
  assert.match(list, /label=\{copy\.recentRemove\(query\)\}/);
  assert.match(list, /<Icon name="history"/);
});

test("every place in the app's search has one pin", () => {
  const list = read("../src/features/map/search/SearchSuggestionList.tsx");
  assert.match(list, /hub: "map-marker-outline",/);
  assert.match(list, /place: "map-marker-outline",/);
});
