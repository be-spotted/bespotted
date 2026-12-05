import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Device test 2 G02: photon.komoot.io answers 403 to okhttp's User-Agent, so
// the app found no streets or places and said "nothing found".
test("the app names itself to photon with a generic User-Agent, the web sends none", () => {
  const native = read("src/lib/config.ts");
  assert.match(
    native,
    /"User-Agent": `Bespotted\/\$\{Constants\.expoConfig\?\.version \?\? "unknown"\} \(\+https:\/\/be-spotted\.org\)`/,
  );
  const header = native.slice(native.indexOf("PLACE_SEARCH_HEADERS"), native.indexOf("};", native.indexOf("PLACE_SEARCH_HEADERS")));
  assert.doesNotMatch(header, /user(Id|Name)|email|clerk|session|location/i);
  assert.match(read("webapp/src/lib/config.ts"), /export const PLACE_SEARCH_HEADERS: Readonly<Record<string, string>> = \{\};/);
  assert.match(read("src/features/search/placeSearch.ts"), /fetch\(url\.toString\(\), \{ signal, headers: PLACE_SEARCH_HEADERS \}\)/);
});

test("a failed place lookup says so instead of nothing found", () => {
  const hook = read("src/features/map/search/usePlaceSearch.ts");
  assert.match(hook, /setFailedQuery\(query\);\n\s*setPlaceSuggestions\(\[\]\);/);
  assert.match(hook, /placeSearchFailed: !!generalQuery && failedQuery === generalQuery/);
  const list = read("src/features/map/search/SearchSuggestionList.tsx");
  assert.match(list, /failed \? MAP_COPY\[language\]\.placeSearchFailed : view\.showEmpty \? copy\.nothingFound\(query\)/);
  assert.match(read("src/features/map/view/SearchSection.tsx"), /placeSearchFailed=\{ctx\.placeSearchFailed\}/);
});
