import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { uniqueNearbyPlaces, RESERVED_PLACE_SLOTS } = await import("../src/features/map/search/nearbyPlaces.ts");
const { demoMentionSuggestions } = await import("../src/features/spots/useMentionSearch.ts");
const { draftPlaceAt } = await import("../src/features/map/useDraftHubPlace.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("nearby places drop a repeat of the same name close by, keep a far namesake", () => {
  const place = (title, coordinate, subtitle = "Wrocław") => ({ id: `${title}${coordinate}`, title, subtitle, coordinate });
  const kept = uniqueNearbyPlaces([
    place("Rynek", [17.032, 51.11]),
    place("RYNEK", [17.04, 51.115]),
    place("Rynek", [17.2, 51.11]),
    place("Rynek", [17.032, 51.11], "Oława"),
  ]);
  assert.equal(kept.length, 3);
  assert.equal(RESERVED_PLACE_SLOTS, 3);
});

test("demo mentions suggest named, non-anonymous authors once each", () => {
  const spot = (authorName, extra = {}) => ({ authorId: authorName, authorName, authorAvatar: null, isAnonymous: false, ...extra });
  const found = demoMentionSuggestions(
    [spot("Ala Kot"), spot("Ala Kot"), spot("Alan", { isAnonymous: true }), spot("Al"), spot("Bob", { authorHandle: "alabob" })],
    "ala",
  );
  assert.deepEqual(found.map((item) => item.handle), ["alakot", "alabob"]);
});

test("a draft joins a loaded place only inside the area the map has loaded", () => {
  const places = [{ id: "pwr", name: "PWr", green: false, latitude: 51.1079, longitude: 17.0617 }];
  const loaded = { places, area: [17, 51, 17.2, 51.2] };
  assert.equal(draftPlaceAt([17.0617, 51.1079], loaded, [])?.id, "pwr");
  assert.equal(draftPlaceAt([17.0617, 51.1079], { places, area: null }, []), null);
  assert.equal(draftPlaceAt([17.0617, 51.1079], { places, area: [18, 52, 18.2, 52.2] }, []), null);
});

test("the web hooks are thin wrappers around the shared cores", () => {
  assert.match(read("webapp/src/features/profile/useScheduledSpots.ts"), /from "@shared\/features\/profile\/useScheduledSpots"/);
  assert.match(read("webapp/src/features/spots/useTopReply.ts"), /from "@shared\/features\/spots\/useTopReply"/);
  assert.match(read("webapp/src/features/map/controller/useDraftHubPlace.ts"), /from "@shared\/features\/map\/useDraftHubPlace"/);
  const mentions = read("webapp/src/features/spots/useMentionAutocomplete.ts");
  assert.match(mentions, /useMentionSearch\(source, phrase\)/);
  assert.doesNotMatch(mentions, /useQuery|users\.search/, "the web keeps only the field handling");
  const search = read("webapp/src/features/map/controller/useSearchController.ts");
  assert.match(search, /from "@shared\/features\/map\/search\/nearbyPlaces"/);
  assert.doesNotMatch(search, /const uniqueNearbyPlaces/);
  for (const path of [
    "src/features/profile/useScheduledSpots.ts",
    "src/features/spots/useTopReply.ts",
    "src/features/spots/useMentionSearch.ts",
    "src/features/map/useDraftHubPlace.ts",
    "src/features/map/search/nearbyPlaces.ts",
  ]) {
    assert.doesNotMatch(read(path), /@shared\/|webapp\/|maplibre|window\.|document\./, path);
  }
});
