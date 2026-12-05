import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

process.env.TZ = "Europe/Warsaw";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { inServerOrder, orderSavedSpots } = await import("../src/features/profile/savedOrder.ts");
const { eventReminderText, eventReminderTitle, isEventReminder } = await import(
  "../src/features/map/notifications/eventReminderCopy.ts"
);
const { thanksCountLabel } = await import("../src/i18n/thanksCountCopy.ts");

const HOUR = 3_600_000;
const now = new Date(2026, 10, 19, 12, 0).getTime();
const at = (offset) => new Date(now + offset).toISOString();
const event = (id, offset) => ({ id, isMeetup: true, meetupAt: null, meetupStartsAt: at(offset) });
const post = (id) => ({ id, isMeetup: false, meetupAt: null, meetupStartsAt: null });

test("saved list: upcoming events first, soonest at the top, the rest in server order", () => {
  const server = [
    post("new-save"),
    event("tomorrow", 24 * HOUR),
    event("past", -HOUR),
    { id: "free-text", isMeetup: true, meetupAt: "jutro o 18", meetupStartsAt: null },
    event("tonight", 2 * HOUR),
    // An official post keeps its start as ISO text in meetupAt only.
    { id: "iso-text", isMeetup: true, meetupAt: at(3 * HOUR), meetupStartsAt: null },
    post("old-save"),
  ];
  assert.deepEqual(
    orderSavedSpots(server, now).map((spot) => spot.id),
    ["tonight", "iso-text", "tomorrow", "new-save", "past", "free-text", "old-save"],
  );
});

test("saved list: normalizing must not undo the server's order", () => {
  const server = [{ id: "b" }, { id: "a" }, { id: "c" }];
  const normalized = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(inServerOrder(server, normalized).map((spot) => spot.id), ["b", "a", "c"]);
});

test("event reminder row: title and the event's own time", () => {
  const item = { kind: "event_reminder", spot: event("e", HOUR) };
  assert.equal(isEventReminder(item), true);
  assert.equal(isEventReminder({ kind: "reply" }), false);
  assert.equal(eventReminderTitle("pl"), "Zapisane wydarzenie");
  assert.equal(eventReminderText(item, "pl", now), "dziś 13:00");
  assert.equal(eventReminderText(item, "en", now), "today 13:00");
  const isoOnly = { kind: "event_reminder", spot: { isMeetup: true, meetupAt: at(HOUR), meetupStartsAt: null } };
  assert.equal(eventReminderText(isoOnly, "pl", now), "dziś 13:00");
  assert.equal(eventReminderText({ kind: "event_reminder", spot: null }, "pl", now), "Zaczyna się za godzinę");
});

test("thanks count label uses Polish plurals", () => {
  const pl = (count) => thanksCountLabel(count, "pl");
  assert.equal(pl(1), "1 podziękowanie");
  assert.equal(pl(2), "2 podziękowania");
  assert.equal(pl(4), "4 podziękowania");
  assert.equal(pl(5), "5 podziękowań");
  assert.equal(pl(12), "12 podziękowań");
  assert.equal(pl(14), "14 podziękowań");
  assert.equal(pl(22), "22 podziękowania");
  assert.equal(pl(25), "25 podziękowań");
  assert.equal(pl(112), "112 podziękowań");
  assert.equal(thanksCountLabel(12, "en"), "12 thanks");
});

test("reminder and thanks text has no exclamation marks or long dashes", () => {
  for (const text of [
    eventReminderTitle("pl"),
    eventReminderTitle("en"),
    eventReminderText({ kind: "event_reminder" }, "pl", now),
    eventReminderText({ kind: "event_reminder" }, "en", now),
    thanksCountLabel(3, "pl"),
  ]) {
    assert.doesNotMatch(text, /[!\u2013\u2014]/);
  }
});
