import assert from "node:assert/strict";
import test from "node:test";

import {
  fallbackProfileHandle,
  hubIdForTopic,
  initialFor,
  isEditableProfileHandle,
  normalizeProfileHandleInput,
  normalizeSearchValue,
  profileHandleFor,
  sanitizeProfileHandleInput,
  searchTokensFor,
  topicFromHubId,
  topicIconFor,
} from "../src/lib/text.ts";

test("Polish text is normalized consistently for search", () => {
  assert.equal(
    normalizeSearchValue("Zażółć gęślą jaźń — Łódź"),
    "zazolc gesla jazn — lodz",
  );
  assert.deepEqual(searchTokensFor("  Kawa, Łódź! #Sąsiedzi  "), [
    "kawa",
    "lodz",
    "sasiedzi",
  ]);
});

test("profile labels and handles have safe fallbacks", () => {
  assert.equal(initialFor("  żaneta"), "Ż");
  assert.equal(initialFor("  "), "?");
  assert.equal(
    profileHandleFor({
      id: "user-1",
      displayName: "Ta sama nazwa",
      handle: "unikalny_tag",
    }),
    "@unikalny_tag",
  );
  assert.equal(
    profileHandleFor({ id: "user-1", displayName: "Ta sama nazwa" }),
    `@${fallbackProfileHandle("user-1")}`,
  );
  assert.equal(profileHandleFor(null), "@u_profil");
  assert.equal(normalizeProfileHandleInput("  @Nowy_Tag  "), "nowy_tag");
  assert.equal(isEditableProfileHandle("nowy_tag"), true);
  assert.equal(isEditableProfileHandle("u_system"), false);
  assert.equal(isEditableProfileHandle("ma-kreske"), false);
  assert.equal(sanitizeProfileHandleInput("  @Żółty Ptak-42  "), "zolty_ptak_42");
});

test("topic hub identifiers round-trip", () => {
  const id = hubIdForTopic("kawa");
  assert.equal(id, "topic:kawa");
  assert.equal(topicFromHubId(id), "kawa");
  assert.equal(topicFromHubId("nearby"), null);
});

test("topic icons normalize Polish labels and remain semantically distinct", () => {
  assert.equal(topicIconFor("Bezpieczeństwo"), "shield-alert-outline");
  assert.equal(topicIconFor("spotkanie"), "calendar-account-outline");
  assert.equal(topicIconFor("rower"), "bike");
  assert.equal(topicIconFor("zguba"), "magnify");
  assert.equal(topicIconFor("dowolny temat"), "message-text-outline");
});
