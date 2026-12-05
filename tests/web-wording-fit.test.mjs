import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { moderationNoticeText, noticeQuote, renderableNotifications } = await import(
  "../src/features/map/notifications/notificationInbox.ts"
);
const { SHELL_COPY } = await import("../src/i18n/shellCopy.ts");
const { COPY } = await import("../src/i18n/copy.ts");

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const webSrc = path.resolve(new URL("../webapp/src", import.meta.url).pathname);
const sources = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });

test("a notice names the text it is about in its one line", () => {
  const until = "2026-11-11T09:30:00.000Z";
  const before = Date.parse("2026-11-08T12:00:00.000Z");
  const preview = "Noc Politechniki 20.11 w budynku C-13, wejście od strony parku";
  const approved = moderationNoticeText(
    { kind: "moderation_approved", moderation: { validUntil: until, canRetry: true, preview } },
    "pl",
    before,
  );
  assert.match(approved.parts[0], /^Możesz ponownie wysłać „Noc Politechniki 20\.11 w budynku C-13…” do /);
  assert.equal(approved.quoted, true, "no second content line repeats the quote");
  const outcome = moderationNoticeText(
    { kind: "report_outcome", moderation: { outcome: "dismissed", targetType: "spot", preview: "kebabik" } },
    "en",
  );
  assert.equal(outcome.parts[0], 'Not hidden: "kebabik".');
  assert.ok(outcome.appeal, "the appeal stays");
  assert.equal(noticeQuote("  a\n b  "), "a b");
  assert.equal(noticeQuote(""), null);
});

test("an approval whose window has passed leaves the list and the badge", () => {
  const now = Date.parse("2026-11-20T12:00:00.000Z");
  const approval = (id, validUntil) => ({ id, kind: "moderation_approved", spot: null, moderation: { validUntil } });
  const kept = renderableNotifications(
    [approval("open", "2026-11-21T12:00:00.000Z"), approval("spent", "2026-11-17T23:51:00.000Z"), approval("bare")],
    () => true,
    now,
  );
  assert.deepEqual(kept.map((item) => item.id), ["open", "bare"]);
});

test("rail labels stay on one line and the copy fits the rail", () => {
  const css = read("../webapp/src/styles/shell.css");
  const label = /\.nav-rail-label \{([^}]*)\}/.exec(css)?.[1] ?? "";
  assert.match(label, /white-space: nowrap/);
  assert.doesNotMatch(label, /overflow-wrap|line-clamp/, "never broken inside a word");
  for (const language of ["pl", "en"]) {
    for (const text of [SHELL_COPY[language].feedbackShort, SHELL_COPY[language].saved, COPY[language].settings]) {
      assert.ok(text.length <= 13, `"${text}" is longer than "Powiadomienia", the widest rail label`);
    }
  }
});

test("tab labels never wrap, and the Google mark is on the Google button and the menu's sign-in row only", () => {
  assert.match(read("../webapp/src/styles/lists.css"), /\.tab-label \{[^}]*white-space: nowrap/);
  const owners = sources(webSrc).filter((file) => /google-g-logo/.test(readFileSync(file, "utf8")));
  assert.deepEqual(owners.map((file) => path.relative(webSrc, file)), ["features/auth/SignInPrompt.tsx", "features/shell/AccountMenu.tsx"]);
});
