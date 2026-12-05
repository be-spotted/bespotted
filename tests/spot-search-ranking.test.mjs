import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { rankSpotSuggestions } = await import("../src/features/map/search/spotSearchRanking.ts");
const { normalizeSearchValue, searchTokensFor } = await import("../src/lib/text.ts");

const NOW = Date.parse("2026-11-03T12:00:00.000Z");

const spot = (id, { caption = "", topics = [], author = "Ala", distanceKm = 1, hoursAgo = 1, isMeetup = false, replies = 0, likes = 0 } = {}) => {
  const topicText = topics.join(" ");
  const meetupAlias = isMeetup ? "wydarzenie event spotkanie meetup" : "";
  const searchable = [caption, topicText, author, meetupAlias].filter(Boolean).join(" ");
  return {
    id,
    caption,
    authorName: author,
    topicList: topics,
    isMeetup,
    latitude: 52,
    longitude: 21,
    distanceKm,
    repliesCount: replies,
    likesCount: likes,
    createdAt: new Date(NOW - hoursAgo * 3600000).toISOString(),
    createdAtMs: NOW - hoursAgo * 3600000,
    captionNormalized: normalizeSearchValue(caption),
    captionTokens: searchTokensFor(caption),
    topicNormalized: normalizeSearchValue(topicText),
    topicTokens: searchTokensFor(topicText),
    authorNormalized: normalizeSearchValue(author),
    authorTokens: searchTokensFor(author),
    meetupAliasNormalized: normalizeSearchValue(meetupAlias),
    meetupAliasTokens: searchTokensFor(meetupAlias),
    searchableNormalized: normalizeSearchValue(searchable),
    searchableTokens: searchTokensFor(searchable),
  };
};

test("short or empty queries give no spot suggestions", () => {
  assert.deepEqual(rankSpotSuggestions([spot("a", { caption: "kawa" })], "k", NOW), []);
  assert.deepEqual(rankSpotSuggestions([spot("a", { caption: "kawa" })], "  ", NOW), []);
});

test("every query token must appear, and accents do not matter", () => {
  const spots = [spot("a", { caption: "Żurek na Łące" }), spot("c", { caption: "łąka" }), spot("b", { caption: "kawa na rynku" })];
  assert.deepEqual(rankSpotSuggestions(spots, "zurek lace", NOW).map((s) => s.id), ["a"]);
  assert.deepEqual(rankSpotSuggestions(spots, "laka", NOW).map((s) => s.id), ["c"]);
  assert.deepEqual(rankSpotSuggestions(spots, "kawa obiad", NOW), []);
});

test("caption matches beat author matches, then closer spots win ties", () => {
  const spots = [
    spot("author", { caption: "inny wpis", author: "Kawa" }),
    spot("far", { caption: "kawa", distanceKm: 12 }),
    spot("near", { caption: "kawa", distanceKm: 0.4 }),
  ];
  assert.deepEqual(rankSpotSuggestions(spots, "kawa", NOW).map((s) => s.id), ["near", "far", "author"]);
});

test("a suggestion has the map coordinate and a compact subtitle", () => {
  const [first] = rankSpotSuggestions(
    [spot("a", { caption: "kawa", topics: ["jedzenie", "rynek", "inne"], distanceKm: 0.25 })],
    "kawa",
    NOW,
  );
  assert.equal(first.kind, "spot");
  assert.deepEqual(first.coordinate, [21, 52]);
  assert.equal(first.subtitle, "Ala · 250 m · #jedzenie #rynek");
});

test("results stop at the suggestion limit", () => {
  const spots = Array.from({ length: 15 }, (_, i) => spot(`s${i}`, { caption: "kawa" }));
  assert.equal(rankSpotSuggestions(spots, "kawa", NOW).length, 10);
});

test("an anonymous spot shows the client's label, not the server's Polish name", () => {
  const anonymous = { ...spot("a", { caption: "kawa na rynku", author: "Anonimowy wpis", distanceKm: 0.5 }), isAnonymous: true };
  const named = spot("b", { caption: "kawa w C-13", author: "Ala", distanceKm: 0.6 });
  const [first, second] = rankSpotSuggestions([anonymous, named], "kawa", NOW, "Anonymous post");
  assert.equal(first.subtitle, "Anonymous post · 500 m");
  assert.equal(second.subtitle, "Ala · 600 m");
});

test("a distance has the reader's decimal mark, as in the feed (device test F19)", () => {
  const far = [spot("a", { caption: "kawa", distanceKm: 2.14 })];
  assert.equal(rankSpotSuggestions(far, "kawa", NOW, undefined, "pl")[0].subtitle, "Ala · 2,1 km");
  assert.equal(rankSpotSuggestions(far, "kawa", NOW, undefined, "en")[0].subtitle, "Ala · 2.1 km");
});
