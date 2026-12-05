import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { notificationGlyph, notificationHeadline } = await import("../src/features/notifications/notificationRowText.ts");

const base = { id: "n1", actorId: "u1", actorName: "Ala", createdAt: "2026-11-20T10:00:00Z", readAt: null };
const now = Date.parse("2026-11-20T12:00:00Z");

test("a mention reads like the web: the name and 'Wspomina o Tobie', with her picture", () => {
  const item = { ...base, kind: "mention", spot: { id: "s1", caption: "hej @ala" } };
  assert.deepEqual(notificationHeadline(item, "pl", now), { actor: "Ala", kind: "Wspomina o Tobie" });
  assert.equal(notificationGlyph(item), null);
});

test("an anonymous mention names nobody and shows the incognito glyph", () => {
  const item = { ...base, actorId: null, kind: "mention", spot: { id: "s1", caption: "x", isAnonymous: true } };
  assert.deepEqual(notificationHeadline(item, "en", now), {
    actor: "Anonymous post",
    kind: "Someone mentioned you in an anonymous post",
  });
  assert.equal(notificationGlyph(item), "incognito");
});

test("a followed post, a reply and a notice get their own kind and glyph", () => {
  assert.equal(notificationHeadline({ ...base, kind: "followed_spot" }, "pl", now).kind, "Nowy wpis");
  assert.equal(notificationGlyph({ ...base, kind: "followed_spot", spot: { isAnonymous: true } }), "incognito");
  assert.equal(notificationGlyph({ ...base, kind: "followed_spot", spot: { isAnonymous: false } }), null);
  assert.equal(notificationGlyph({ ...base, kind: "moderation_hidden" }), "eye-off-outline");
  assert.equal(notificationGlyph({ ...base, kind: "report_outcome" }), "flag-outline");
  assert.equal(notificationGlyph({ ...base, kind: "event_reminder" }), "calendar-clock-outline");
  assert.equal(notificationGlyph({ ...base, kind: "operator_report" }), "shield-alert-outline");
});

test("a like notification shows the thanker's name, picture and plural other count", () => {
  const single = { ...base, kind: "like", spot: { id: "s1", caption: "hej", likesCount: 1 } };
  assert.deepEqual(notificationHeadline(single, "pl", now), { actor: "Ala", kind: "Dziękuje za Twój wpis" });
  assert.deepEqual(notificationHeadline(single, "en", now), { actor: "Ala", kind: "Thanked your post" });
  assert.equal(notificationGlyph(single), null);

  const two = { ...base, kind: "like", spot: { id: "s1", caption: "hej", likesCount: 2 } };
  assert.equal(notificationHeadline(two, "pl", now).kind, "i 1 inna osoba dziękują za Twój wpis");
  assert.equal(notificationHeadline(two, "en", now).kind, "and 1 other thanked your post");

  const six = { ...base, kind: "like", spot: { id: "s1", caption: "hej", likesCount: 6 } };
  assert.equal(notificationHeadline(six, "pl", now).kind, "i 5 innych osób dziękuje za Twój wpis");
  assert.equal(notificationHeadline(six, "en", now).kind, "and 5 others thanked your post");
});
