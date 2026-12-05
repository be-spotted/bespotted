import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the phone search is the web's pill built from the shared primitives, without Paper", () => {
  const section = read("src/features/map/view/SearchSection.tsx");
  const list = read("src/features/map/search/SearchSuggestionList.tsx");
  for (const source of [section, list]) assert.doesNotMatch(source, /react-native-paper/);
  assert.match(section, /useSteadySuggestions\(/);
  assert.match(section, /useSearchText\(/);
  assert.match(section, /icon="arrow-left"[^>]*onPress=\{close\}/);
  assert.match(list, /<ListRow[\s\S]*dense[\s\S]*trailing=/);
  assert.match(read("src/features/map/search/SearchPanel.tsx"), /keyboardShouldPersistTaps="handled"/);
  assert.match(list, /copy\.peopleNeedAccount/);
  assert.match(list, /copy\.nothingFound\(query\)/);
  assert.match(read("src/features/map/view/MapStatusSection.tsx"), /const covered = [^;]*ctx\.searchFullscreenOpen;[\s\S]*<MapFabs\s+hidden=\{covered\}/);
});

test("the dropdown stays above the keyboard and under min(50%, 372)", () => {
  const section = read("src/features/map/view/SearchSection.tsx");
  assert.match(section, /PANEL_MAX = 372/);
  assert.match(section, /Math\.min\(window\.height \* 0\.5, PANEL_MAX, roomAbove\)/);
  assert.match(section, /keyboardHeight/);
});

test("the app search finds people as a guest, our places and one row per place, as the web does", () => {
  const hook = read("src/features/map/search/useMapSearchSuggestions.ts");
  assert.match(hook, /guestPeopleSearch: true/);
  assert.match(hook, /hubSearchCandidates\(/);
  assert.match(hook, /reservedPlaceSlots: RESERVED_PLACE_SLOTS/);
  assert.match(hook, /visiblePlaces: uniqueNearbyPlaces/);
  const screen = read("src/features/map/MapScreen.tsx");
  assert.match(screen, /useMapSearchSuggestions\(/);
  assert.match(screen, /useMapSearchSelection\(/);
  assert.doesNotMatch(screen, /useSuggestionSelection\(/);
});

test("a person or a post opens over the search, so Back returns to it with the query", async () => {
  const { returnsToSearch } = await import("../src/features/map/search/searchReturn.ts");
  assert.equal(returnsToSearch({ kind: "profile" }), true);
  assert.equal(returnsToSearch({ kind: "spot" }), true);
  for (const kind of ["place", "hub", "topic"]) assert.equal(returnsToSearch({ kind }), false, kind);
  const hook = read("src/features/map/search/useMapSearchSelection.ts");
  assert.match(hook, /setSearchQuery\(typed\);\n\s*setSearchExpanded\(true\);/);
});

test("X clears the text and keeps search open; the back arrow closes it (device test F06)", () => {
  const section = read("src/features/map/view/SearchSection.tsx");
  assert.match(section, /icon="close"[^>]*onPress=\{clearText\}/);
  const clearText = section.slice(section.indexOf("const clearText"), section.indexOf("const fillRecent"));
  assert.match(clearText, /change\(""\)/);
  assert.match(clearText, /inputRef\.current\?\.focus\(\)/);
  assert.doesNotMatch(clearText, /clearSearch/);
  assert.match(section, /const close = \(\) => \{\n\s*closeKeyboard\(\);\n\s*ctx\.clearSearch\(\);/);
});

test("a picked result closes the keyboard natively and lowers the list when the map moves (F04)", () => {
  const section = read("src/features/map/view/SearchSection.tsx");
  assert.match(section, /KeyboardController\.dismiss\(\)/);
  // Kept mounted and hidden, the field is blurred natively once search closes.
  assert.match(section, /if \(!shown && wasShown\.current\) closeKeyboard\(\);/);
  assert.match(section, /onSelect=\{select\}/);
  const select = section.slice(section.indexOf("const select ="), section.indexOf("const close ="));
  assert.match(select, /closeKeyboard\(\);\n\s*if \(movesMap\(suggestion\)\) ctx\.snapFeedSheet\("peek"\);\n\s*ctx\.selectSearchSuggestion\(suggestion\);/);
  assert.match(section, /suggestion\.kind === "place" \|\| \(suggestion\.kind === "hub" && !suggestion\.spots\.length\) \|\| suggestion\.kind === "spot"/);
});

test("the pill is opaque, so map labels and the list header never read through (F14)", () => {
  const section = read("src/features/map/view/SearchSection.tsx");
  assert.match(section, /backgroundColor: colors\.surfaceRaised,/);
  assert.doesNotMatch(section, /colors\.glass/);
});

test("the web panel also says a failed place lookup, not nothing found", () => {
  const web = read("webapp/src/features/map/SearchSuggestionList.tsx");
  assert.match(web, /ctx\.placeSearchFailed && !view\.showLoading && !view\.stale \? \(\s*<div className="search-suggestion-empty">\{MAP_COPY\[ctx\.language\]\.placeSearchFailed\}<\/div>/);
});

test("search rows use the web's icons: a pin for every place, the post glyph for a post (F19)", () => {
  const list = read("src/features/map/search/SearchSuggestionList.tsx");
  assert.match(list, /hub: "map-marker-outline",\n\s*spot: "message-text-outline",\n\s*place: "map-marker-outline",/);
});

test("search is built ahead, hidden, and opening only shows it", () => {
  const section = read("src/features/map/view/SearchSection.tsx");
  assert.match(section, /setTimeout\(\(\) => startTransition\(\(\) => setAhead\(true\)\), BUILD_AFTER_MS\)/);
  assert.match(section, /display: shown \? "flex" : "none"/);
  assert.doesNotMatch(section, /autoFocus/);
  assert.match(read("src/ui/motion/useEnter.ts"), /if \(!shown\) \{\s+progress\.value = 0;/);
});

test("search focuses its field once the entry has played, so one tap raises the keyboard", () => {
  const section = read("src/features/map/view/SearchSection.tsx");
  assert.doesNotMatch(section, /onLayout|focusOnLayout|autoFocus/);
  assert.match(section, /setTimeout\(\(\) => inputRef\.current\?\.focus\(\), GROW\.ms\)/);
});

test("a touch outside the pill blurs the field and hides the keyboard", () => {
  const section = read("src/features/map/view/SearchSection.tsx");
  assert.match(section, /useSearchOutsideTouch\(/);
  assert.match(section, /onTouchStart=\{touch\.inside\}/);
  assert.match(section, /inputRef\.current\.blur\(\);\n\s*closeKeyboard\(\);/);
  const root = read("src/features/map/search/SearchOutsideTouch.tsx");
  assert.match(root, /if \(!wasInside\) state\.current\.putAway\?\.\(\);/);
  assert.match(read("src/features/map/view/MapScreenView.tsx"), /<SearchOutsideTouch style=\{styles\.root\}>/);
});
