import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("../../tests/support/ts-extension-loader.mjs", import.meta.url);

const { compare, fetchDaysFor, statsView, answeredShare, isQuiet } = await import("../src/stats/statsModel.ts");
const { countScale, labelEvery, labelledIndexes, barWidth } = await import("../src/stats/chartScale.ts");
const { formatDay, formatWeekday, formatNumber, formatPercent, formatSigned, isWeekend } = await import("../src/format.ts");

const day = (date, values = {}) => ({
  day: date,
  newAccounts: 0,
  activeAccounts: 0,
  posts: 0,
  replies: 0,
  postsAnsweredInDay: 0,
  ...values,
});
const isoDay = (offset) => new Date(Date.UTC(2026, 10, 15 - offset)).toISOString().slice(0, 10);

test("the previous period comes from the same request while the API allows it", () => {
  assert.equal(fetchDaysFor(7), 14);
  assert.equal(fetchDaysFor(14), 28);
  assert.equal(fetchDaysFor(30), 60);
  assert.equal(fetchDaysFor(60), 60);
});

test("a view splits newest-first days into the range and the period before it", () => {
  const days = Array.from({ length: 14 }, (_, offset) => day(isoDay(offset), { posts: offset < 7 ? 2 : 1, postsAnsweredInDay: offset < 7 ? 1 : 0 }));
  const view = statsView({ accounts: 16, activeLast7Days: 6, days }, 7);
  assert.equal(view.today, "2026-11-15");
  assert.equal(view.days[0].day, "2026-11-09", "oldest first for the charts");
  assert.equal(view.days.at(-1).day, "2026-11-15");
  assert.equal(view.current.posts, 14);
  assert.equal(view.previous.posts, 7);
  assert.equal(answeredShare(view.current), 0.5);
  assert.equal(answeredShare(view.previous), 0);
});

test("a range at the API maximum has no previous period", () => {
  const days = Array.from({ length: 60 }, (_, offset) => day(isoDay(offset)));
  const view = statsView({ accounts: 1, activeLast7Days: 0, days }, 60);
  assert.equal(view.previous, null);
  assert.equal(isQuiet(view), true);
  assert.equal(answeredShare(view.current), null);
});

test("comparison names its direction and stays neutral from a zero base", () => {
  assert.deepEqual(compare(5, null), { kind: "none" });
  assert.deepEqual(compare(3, 3), { kind: "flat" });
  assert.deepEqual(compare(4, 0), { kind: "fromZero", diff: 4 });
  assert.deepEqual(compare(6, 4), { kind: "up", diff: 2, ratio: 0.5 });
  assert.deepEqual(compare(1, 4), { kind: "down", diff: -3, ratio: -0.75 });
});

test("count axes start at zero with whole, round steps", () => {
  assert.deepEqual(countScale(0), { max: 1, ticks: [0] });
  assert.deepEqual(countScale(1), { max: 1, ticks: [0, 1] });
  assert.deepEqual(countScale(3), { max: 3, ticks: [0, 1, 2, 3] });
  assert.deepEqual(countScale(7), { max: 8, ticks: [0, 2, 4, 6, 8] });
  assert.deepEqual(countScale(16), { max: 20, ticks: [0, 5, 10, 15, 20] });
  assert.deepEqual(countScale(130), { max: 150, ticks: [0, 50, 100, 150] });
  for (const max of [1, 2, 9, 11, 47, 999]) {
    const scale = countScale(max);
    assert.ok(scale.max >= max);
    assert.ok(scale.ticks.length <= 5, `${max}: ${scale.ticks}`);
    assert.ok(scale.ticks.every(Number.isInteger));
  }
});

test("date labels thin out to fit and always include today", () => {
  assert.equal(labelEvery(7, 700), 1);
  assert.equal(labelEvery(14, 330), 3);
  assert.equal(labelEvery(60, 600), 7);
  assert.equal(labelEvery(60, 300), 14);
  assert.deepEqual(labelledIndexes(14, 3), [1, 4, 7, 10, 13]);
  assert.equal(labelledIndexes(60, 7).at(-1), 59);
  assert.equal(barWidth(100), 24);
  assert.equal(barWidth(10), 7);
  assert.equal(barWidth(2), 2);
});

test("numbers and dates read the Polish way", () => {
  assert.equal(formatDay("2026-11-12"), "12 lis");
  assert.equal(formatWeekday("2026-11-12"), "czw.");
  assert.equal(formatNumber(12345), "12 345");
  assert.equal(formatPercent(0.375), "38%");
  assert.equal(formatSigned(3), "+3");
  assert.equal(formatSigned(-3), "−3");
  assert.equal(formatSigned(0), "0");
  assert.equal(isWeekend("2026-11-14"), true);
  assert.equal(isWeekend("2026-11-13"), false);
});
