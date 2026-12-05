import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

// Day words and quick times are about the browser's own zone: pin one.
process.env.TZ = "Europe/Warsaw";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  EVENT_TIME_COPY,
  eventEndsLine,
  eventExpiresAt,
  eventNoteOf,
  eventStartOf,
  eventStartProblem,
  eventTag,
  eventWhenLabel,
  formatEventStart,
  isPastEvent,
  MAX_EVENT_AHEAD_DAYS,
} = await import("../src/features/spots/eventTime.ts");
const { hubSpotsInOrder, spotPinFace } = await import("../src/features/map/spotPin.ts");
const { defaultEventStart, eventFieldProblem, eventQuickChoices } = await import(
  "../src/features/spots/eventQuickChoices.ts"
);

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// Thursday 2026-11-19, 12:00 in Warsaw.
const now = new Date(2026, 10, 19, 12, 0).getTime();
const at = (day, hour, minute = 0) => new Date(2026, 10, day, hour, minute).getTime();
const iso = (time) => new Date(time).toISOString();
const event = (fields) => ({ isMeetup: true, meetupAt: null, meetupStartsAt: null, ...fields });

test("the start comes from the timestamp, or from an old ISO text, never from free text", () => {
  assert.equal(eventStartOf(event({ meetupStartsAt: iso(at(20, 18)) })), at(20, 18));
  assert.equal(eventStartOf(event({ meetupAt: "2026-11-20T17:00:00Z" })), at(20, 18));
  assert.equal(eventStartOf(event({ meetupAt: "Sobota - około 19:00" })), null);
  assert.equal(eventStartOf(event({ meetupAt: "12/4" })), null);
  assert.equal(eventStartOf({ ...event({ meetupStartsAt: iso(at(20, 18)) }), isMeetup: false }), null);
});

test("the text shows next to a start, an ISO text does not show twice", () => {
  assert.equal(eventNoteOf(event({ meetupAt: "każdy piątek o 19:00" })), "każdy piątek o 19:00");
  assert.equal(eventNoteOf(event({ meetupAt: "2026-11-20T17:00:00Z" })), null);
  assert.equal(eventNoteOf(event({ meetupAt: " przy wejściu ", meetupStartsAt: iso(at(20, 18)) })), "przy wejściu");
});

test("a start reads as today, tomorrow or a date, in Polish and English", () => {
  assert.equal(formatEventStart(at(19, 18), "pl", now), "dziś 18:00");
  assert.equal(formatEventStart(at(20, 9, 5), "pl", now), "jutro 09:05");
  assert.equal(formatEventStart(at(19, 18), "en", now), "today 18:00");
  assert.equal(formatEventStart(at(20, 18), "en", now), "tomorrow 18:00");
  assert.equal(formatEventStart(at(21, 18), "pl", now), "sob. 21 lis, 18:00");
  assert.equal(formatEventStart(at(21, 18), "en", now), "Sat 21 Nov, 18:00");
  assert.equal(formatEventStart(at(23, 7, 5), "en", now), "Mon 23 Nov, 07:05");
});

test("a tag says the stored time in the interface language, or only the label", () => {
  const timed = event({ meetupStartsAt: iso(at(20, 18)), meetupAt: "przy wejściu" });
  assert.equal(eventTag(timed, "Wydarzenie", "pl", now), "Wydarzenie · jutro 18:00");
  assert.equal(eventTag(event({ meetupAt: "2026-11-21T17:00:00Z" }), "Event", "en", now), "Event · Sat 21 Nov, 18:00");
  assert.equal(
    eventTag(event({ meetupAt: "Wtorek 17 listopada 2026 r., godz. 11:00-14:00" }), "Event", "en", now),
    "Event",
  );
  assert.equal(eventWhenLabel(event({ meetupAt: "Sobota - około 19:00" }), "pl", now), "Sobota - około 19:00");
  assert.equal(eventTag(event({}), "Event", "en", now), "Event");
  assert.equal(eventWhenLabel(event({}), "en", now), null);
});

test("an event post disappears 6 hours after the start, never past 31 days", () => {
  assert.equal(eventExpiresAt(at(20, 18), now), at(21, 0));
  const last = now + MAX_EVENT_AHEAD_DAYS * DAY;
  assert.equal(eventExpiresAt(last, now), now + 31 * DAY);
});

test("an event starts after its post goes live and within 31 days", () => {
  assert.equal(eventStartProblem(now + 30_000, now, false), "too_soon");
  assert.equal(eventStartProblem(now + HOUR, now + 2 * HOUR, true), "before_publish");
  assert.equal(eventStartProblem(now + 32 * DAY, now, false), "too_far");
  assert.equal(eventStartProblem(now + HOUR, now, false), null);
  for (const language of ["pl", "en"]) {
    for (const problem of ["too_soon", "before_publish", "too_far"]) {
      assert.ok(EVENT_TIME_COPY[language].problems[problem]);
    }
  }
});

test("a start kept from the edited post is not checked again", () => {
  const begun = at(19, 11);
  assert.equal(eventFieldProblem(iso(begun), begun, now, false), null);
  assert.equal(eventFieldProblem(iso(begun), null, now, false), "too_soon");
  assert.equal(eventFieldProblem(null, null, now, false), null);
});

test("quick event times are only future ones and Saturday only when it is not tomorrow", () => {
  assert.deepEqual(eventQuickChoices(now, now), {
    today: at(19, 18),
    tomorrow: at(20, 18),
    saturday: at(21, 18),
  });
  const evening = at(19, 19);
  assert.equal(eventQuickChoices(evening, evening).today, null);
  const friday = at(20, 10);
  assert.equal(eventQuickChoices(friday, friday).saturday, null);
  // Publishing later moves what is still possible.
  const publishAt = at(20, 20);
  assert.deepEqual(eventQuickChoices(now, publishAt), { today: null, tomorrow: null, saturday: at(21, 18) });
});

test("an event turned on gets the first quick time, else an hour after it goes live", () => {
  assert.equal(defaultEventStart(now, now), at(19, 18));
  const publishAt = at(22, 10, 2);
  assert.equal(defaultEventStart(now, publishAt), at(22, 11, 5));
});

test("pins and the Upcoming order use the start, old text events go with the posts", () => {
  const timed = { ...event({ meetupStartsAt: iso(at(21, 18)) }), id: "b", createdAt: iso(at(18, 9)), authorName: "a" };
  const soon = { ...event({ meetupAt: "2026-11-19T17:30:00Z" }), id: "c", createdAt: iso(at(17, 9)), authorName: "a" };
  const text = { ...event({ meetupAt: "w sobotę" }), id: "a", createdAt: iso(at(19, 9)), authorName: "a" };
  assert.deepEqual(hubSpotsInOrder([text, timed, soon], now).map((spot) => spot.id), ["c", "b", "a"]);
  assert.deepEqual(spotPinFace(timed, now, "en"), { kind: "time", label: "21 Nov" });
  assert.deepEqual(spotPinFace(timed, now, "pl"), { kind: "time", label: "21 lis" });
  assert.deepEqual(spotPinFace(timed, now), { kind: "time", label: "21.11" });
  assert.deepEqual(spotPinFace(soon, now), { kind: "time", label: "18:30" });
  assert.deepEqual(spotPinFace(text, now), { kind: "initial", label: "A" });
});

test("an event over for more than its visible window reads as past, with its date", () => {
  const started = (hours) => event({ meetupStartsAt: iso(now - hours * HOUR) });
  assert.equal(isPastEvent(started(5), now), false);
  assert.equal(isPastEvent(started(7), now), true);
  assert.equal(isPastEvent(event({ meetupAt: "Sobota" }), now), false);
  assert.equal(eventTag(started(5), "Wydarzenie", "pl", now), "Wydarzenie · dziś 07:00");
  assert.equal(eventTag(event({ meetupStartsAt: iso(at(13, 18)) }), "Wydarzenie", "pl", now), "Wydarzenie · było 13 lis");
  assert.equal(eventTag(event({ meetupStartsAt: iso(at(13, 18)) }), "Event", "en", now), "Event · was 13 Nov");
});

test("an event under way with its post still up never reads as past", () => {
  // A market from 20 Nov 10:00 to January, its post up until then.
  const market = event({ meetupStartsAt: iso(at(20, 10)), expiresAt: iso(new Date(2027, 0, 7).getTime()) });
  const startDay = at(20, 15);
  assert.equal(isPastEvent(market, startDay), false);
  assert.equal(eventTag(market, "Wydarzenie", "pl", startDay), "Wydarzenie · dziś 10:00");
  assert.equal(eventTag(market, "Event", "en", startDay), "Event · today 10:00");
  const later = at(23, 12);
  assert.equal(isPastEvent(market, later), false);
  assert.equal(eventTag(market, "Wydarzenie", "pl", later), "Wydarzenie · od 20 lis");
  assert.equal(eventTag(market, "Event", "en", later), "Event · since 20 Nov");
  assert.equal(eventWhenLabel(market, "en", later), "since 20 Nov");
  // Shown after its post ended, it is past.
  const ended = event({ meetupStartsAt: iso(at(20, 10)), expiresAt: iso(at(20, 16)) });
  assert.equal(isPastEvent(ended, at(20, 17)), true);
  assert.equal(eventTag(ended, "Event", "en", at(21, 9)), "Event · was 20 Nov");
});

test("the end line says the real moment and why when the 31 day limit cuts it", () => {
  assert.equal(eventEndsLine(at(20, 18), now, "en"), "The post disappears 6 h after the start.");
  // The last allowed day, late: the limit ends the post before the 6 hours.
  const late = now + MAX_EVENT_AHEAD_DAYS * DAY - 15 * 60_000;
  assert.equal(
    eventEndsLine(late, now, "en"),
    "The post disappears Sun 20 Dec, 12:00, 31 days after publishing.",
  );
  assert.equal(
    eventEndsLine(late, now, "pl"),
    "Wpis zniknie niedz. 20 gru, 12:00, 31 dni po publikacji.",
  );
  assert.doesNotMatch(eventEndsLine(late, now, "en"), /after the start/);
  // A start past the limit has its own error and no end line.
  assert.equal(eventEndsLine(now + MAX_EVENT_AHEAD_DAYS * DAY + HOUR, now, "en"), null);
});
