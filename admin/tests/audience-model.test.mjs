import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("../../tests/support/ts-extension-loader.mjs", import.meta.url);

const { audienceStats, contentStats } = await import("../src/stats/audience/audienceModel.ts");

const ok = (data) => ({ status: "ok", data });
const blocks = (overrides = {}) => ({
  summary: ok({
    visitors: 6,
    previousVisitors: 4,
    sessions: 9,
    previousSessions: 5,
    newVisitors: 2,
    returningVisitors: 4,
  }),
  daily: { status: "empty" },
  newReturning: { status: "empty" },
  devices: ok([{ label: "phone", visitors: 5 }, { label: "unknown", visitors: 1 }]),
  operatingSystems: { status: "empty" },
  browsers: { status: "notCollected" },
  inAppBrowsers: ok([{ label: "instagram", visitors: 1 }]),
  platforms: ok([{ label: "android", visitors: 4 }, { label: "web", visitors: 2 }]),
  appVersions: ok([{ platform: "android", appVersion: "1.4.0", visitors: 4 }]),
  entrySources: { status: "empty" },
  referrers: { status: "unavailable", reason: "timeout" },
  cities: { status: "notCollected" },
  countries: { status: "notCollected" },
  topEvents: ok([{ event: "spot_opened", events: 12, visitors: 3 }, { event: "odd_event", events: 1, visitors: 1 }]),
  funnel: ok([{ event: "screen_map_opened", visitors: 4 }, { event: "spot_created", visitors: 1 }]),
  sessionLength: ok({ sessions: 3, averageSeconds: 300, medianSeconds: 200, averageActiveSeconds: 100 }),
  ...overrides,
});

test("analytics blocks map to the section's shape with readable names", () => {
  const stats = audienceStats(blocks());
  assert.equal(stats.visitors, 6);
  assert.equal(stats.previousVisitors, 4);
  assert.equal(stats.newVisitors + stats.returningVisitors, 6);
  assert.equal(stats.sessionSeconds, 300);
  assert.deepEqual(stats.devices, [{ name: "Telefon", count: 5 }, { name: "Nieznane", count: 1 }]);
  assert.deepEqual(stats.browsers, [{ name: "Instagram (w aplikacji)", count: 1 }]);
  assert.deepEqual(stats.appVersions, [{ name: "Android 1.4.0", count: 4 }]);
  assert.deepEqual(stats.events.map((row) => row.name), ["Otwarcie wpisu", "odd_event"]);
  assert.deepEqual(stats.funnel, [{ label: "Otwarcie mapy", count: 4 }, { label: "Nowy wpis", count: 1 }]);
});

test("a block without data becomes a gap for its panel only", () => {
  const stats = audienceStats(blocks({ summary: { status: "unavailable", reason: "rateLimited" }, sessionLength: { status: "empty" } }));
  assert.deepEqual(stats.gaps, {
    tiles: "rateLimited",
    countries: "notCollected",
    entrySources: "empty",
    referrers: "timeout",
  });
  assert.equal(stats.previousVisitors, null);
  assert.equal(stats.sessionSeconds, null);
  assert.equal(stats.devices.length, 2);
});

test("content counts map to panels, busiest hours only", () => {
  const hours = Array.from({ length: 24 }, (_, slot) => ({ slot, posts: slot === 18 ? 3 : 0 }));
  const weekdays = Array.from({ length: 7 }, (_, index) => ({ slot: index + 1, posts: index === 6 ? 2 : 0 }));
  const stats = contentStats({
    days: 30,
    timeZone: "Europe/Warsaw",
    teamAccountsExcluded: 2,
    cityMethod: "nearestBuiltInCity",
    cityRadiusKm: 20,
    totals: {
      posts: 5,
      replies: 4,
      events: 1,
      normalPosts: 4,
      anonymousPosts: 2,
      signedPosts: 3,
      photoPosts: 1,
      videoPosts: 1,
      answeredPosts: 3,
      medianMinutesToFirstReply: 120,
      impressions: 42,
      opens: 11,
    },
    cities: [{ name: "Wrocław", posts: 4, replies: 3 }, { name: "other", posts: 1, replies: 0 }],
    hours,
    weekdays,
    topics: [{ topic: "kawa", posts: 2 }],
    places: [{ name: "C-13", posts: 2, replies: 2 }],
    accounts: { accounts: 4, analyticsConsentSaved: 2 },
  });
  assert.deepEqual(stats.cities, [{ name: "Wrocław", count: 4 }, { name: "Poza listą miast", count: 1 }]);
  assert.deepEqual(stats.hours, [{ name: "18:00", count: 3 }]);
  assert.deepEqual(stats.weekdays, [{ name: "nd", count: 2 }]);
  assert.deepEqual(stats.topics, [{ name: "#kawa", count: 2 }]);
  assert.deepEqual(stats.media.map((part) => part.count), [1, 1, 3]);
  assert.deepEqual(stats.kinds.map((part) => part.count), [4, 1]);
  assert.equal(stats.impressions, 42);
  assert.equal(stats.opens, 11);
});
