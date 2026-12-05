import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

process.env.TZ = "Europe/Warsaw";

register("./support/ts-extension-loader.mjs", import.meta.url);
const { shortLength, widestLengths, widestMoments } = await import("../src/features/spots/shortMoment.ts");
const { formatEventStart } = await import("../src/features/spots/eventTime.ts");

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const now = new Date(2026, 10, 19, 12, 0).getTime();
const at = (month, day, hour, minute = 0) => new Date(2026, month, day, hour, minute).getTime();
// Digits are tabular in a chip, so a text never needs more room than a reserved
// one with the same letters and at least as many digits.
const letters = (text) => text.replace(/\d/g, "");
const digits = (text) => text.replace(/\D/g, "").length;
const fits = (text, reserved) =>
  reserved.some((wide) => letters(wide) === letters(text) && digits(wide) >= digits(text));

test("a chip moment is the event start in its one form", () => {
  assert.equal(formatEventStart(at(10, 19, 18), "pl", now), "dziś 18:00");
  assert.equal(formatEventStart(at(10, 20, 9, 5), "pl", now), "jutro 09:05");
  assert.equal(formatEventStart(at(10, 20, 18), "en", now), "tomorrow 18:00");
  assert.equal(formatEventStart(at(11, 4, 18), "en", now), "Fri 4 Dec, 18:00");
  assert.equal(formatEventStart(at(11, 21, 7, 5), "pl", now), "pon. 21 gru, 07:05");
});

test("every chip moment fits the width its chip reserves", () => {
  for (const language of ["pl", "en"]) {
    const reserved = widestMoments(language);
    for (let day = 0; day < 62; day += 1) {
      for (const hour of [0, 9, 10, 23]) {
        const time = now + day * 86_400_000 + (hour - 12) * 3_600_000;
        const text = formatEventStart(time, language, now);
        assert.ok(fits(text, reserved), `${language} ${text}`);
      }
    }
  }
});

test("every custom lifetime fits the width its chip reserves", () => {
  for (const language of ["pl", "en"]) {
    const reserved = widestLengths(language);
    for (let hours = 1; hours <= 31 * 24; hours += 1) {
      assert.ok(fits(shortLength(hours, language), reserved), `${language} ${hours}`);
    }
  }
});

test("no composer chip leaves the row or changes its width", () => {
  const model = source("src/features/spots/composerChips.ts");
  const row = source("webapp/src/features/spots/ComposerOptionChips.tsx");
  // Visibility and lifetime are always there; what does not apply is disabled.
  assert.match(model, /key: "lifetime",[\s\S]*?disabledReason: eventStart !== null/);
  assert.match(model, /key: "visibility",[\s\S]*?disabledReason: anonymous/);
  assert.doesNotMatch(model, /showVisibility/);
  // Every chip text sits on all its alternatives. A value is picked in the
  // chip's menu, so no chip is split into a value and an "x".
  assert.equal((row.match(/<StableLabel /g) ?? []).length, 1);
  assert.match(row, /<StableLabel text=\{chip\.text\} alternatives=\{chip\.alternatives\} \/>/);
  assert.doesNotMatch(row, /mdiPlus|mdiClose/);
  const css = source("webapp/src/styles/composer.css");
  assert.doesNotMatch(css, /composer-chip-slot|composer-chip-value|\.split/);
  assert.match(css, /\.composer-option-chip \{[^}]*padding: 0 12px;/);
});

test("the composer keeps its layout while it is used", () => {
  const css = source("webapp/src/styles/composer.css");
  assert.match(css, /\.composer-body \{\s*scrollbar-gutter: stable;/);
  assert.match(css, /\.composer-option-chip \{[^}]*height: 36px;/);
  assert.match(css, /\.composer-preview \{[^}]*height: 220px;/);
  assert.match(css, /\.composer-place-privacy\.concealed \{ visibility: hidden; \}/);
  // Several pictures share the one picture's box, so the second to the fourth
  // change only what is inside it.
  assert.match(css, /\.composer-pictures \{[^}]*height: 220px;/);
  const row = source("webapp/src/features/spots/ComposerMediaRow.tsx");
  // The preview comes after the photo row, so adding a photo never moves the row.
  const photoRow = row.indexOf('className="composer-media-add"');
  assert.ok(photoRow >= 0);
  assert.ok(photoRow < row.indexOf('className="composer-media-preview"'));
  assert.ok(photoRow < row.indexOf("composer-pictures"));
});

test("under the chip row is one helper line and the calendar rows are 40px", () => {
  const panels = source("webapp/src/features/spots/ComposerOptionPanels.tsx");
  assert.equal((panels.match(/composer-option-line/g) ?? []).length, 1);
  // The picked moments first, then when the post disappears, then where to meet.
  assert.match(panels, /\{moments\.map[\s\S]*?data-reason="lifetime"[\s\S]*?\{ends\}[\s\S]*?\{meetup \? safetyNote : null\}/);
  assert.match(source("webapp/src/styles/dateTimePicker.css"), /\.calendar-grid td \{ padding: 0;/);
});
