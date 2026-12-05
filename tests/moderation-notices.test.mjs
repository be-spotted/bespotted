import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  MODERATION_APPEAL_EMAIL,
  isModerationNotification,
  moderationAppealUrl,
  moderationNoticeText,
  renderableNotifications,
} = await import("../src/features/map/notifications/notificationInbox.ts");
const {
  NOTIFICATIONS_PUSH_PATH,
  isNotificationsPushData,
  spotIdFromPushData,
} = await import("../src/features/notifications/pushPreferences.ts");

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const DASHES = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);

const notice = (kind, targetType = "spot") => ({ kind, moderation: { targetType } });

test("each moderation kind has calm text in both languages that says what the person can do", () => {
  for (const language of ["pl", "en"]) {
    const hiddenSpot = moderationNoticeText(notice("moderation_hidden"), language);
    const hiddenReply = moderationNoticeText(notice("moderation_hidden", "reply"), language);
    const restored = moderationNoticeText(notice("moderation_restored"), language);
    const restoredReply = moderationNoticeText(notice("moderation_restored", "reply"), language);
    const approved = moderationNoticeText(notice("moderation_approved", null), language);
    for (const text of [hiddenSpot, hiddenReply, restored, restoredReply, approved]) {
      assert.ok(text.title && text.body, language);
      const all = JSON.stringify(text);
      assert.doesNotMatch(all, DASHES, "no em or en dashes");
    }
    for (const text of [hiddenSpot, hiddenReply]) {
      assert.ok(text.appeal.lead && text.appeal.tail, "the appeal route is split around a real link");
      assert.ok(!text.body.includes(MODERATION_APPEAL_EMAIL), "the address is rendered as a link, not text");
      assert.ok(text.appeal.tail.includes("14"), "the reply time the Terms promise");
    }
    assert.notEqual(hiddenSpot.title, hiddenReply.title);
    assert.notEqual(restored.title, restoredReply.title);
  }
  assert.equal(moderationNoticeText({ kind: "followed_spot" }, "pl"), null);
  assert.equal(moderationNoticeText({ kind: "operator_report" }, "en"), null);
});

test("a restored notice says only that the hide was lifted, which stays true if the post stays out of sight", () => {
  for (const language of ["pl", "en"]) {
    for (const targetType of ["spot", "reply"]) {
      const text = JSON.stringify(moderationNoticeText(notice("moderation_restored", targetType), language));
      assert.doesNotMatch(text, /visible again|widoczn/i, text);
    }
  }
  assert.match(moderationNoticeText(notice("moderation_restored"), "en").title, /lifted/);
  assert.match(moderationNoticeText(notice("moderation_restored"), "pl").title, /zniesione/);
  const withPost = { kind: "moderation_restored", moderation: { targetType: "spot", spotId: "abc" } };
  assert.ok(moderationNoticeText(withPost, "en").openPost);
  assert.equal(moderationNoticeText(notice("moderation_restored"), "en").openPost, undefined);
});

test("a hidden notice offers the content reference and a mailto link that carries it", () => {
  const item = { kind: "moderation_hidden", moderation: { targetType: "spot", reference: "abc-123" } };
  assert.ok(moderationNoticeText(item, "pl").referenceLabel);
  assert.equal(moderationNoticeText(notice("moderation_hidden"), "pl").referenceLabel, undefined);
  const url = moderationAppealUrl(item, "en");
  assert.equal(
    url,
    `mailto:${MODERATION_APPEAL_EMAIL}?subject=${encodeURIComponent("Appeal, content reference: abc-123")}`,
  );
  const awkward = { kind: "moderation_hidden", moderation: { reference: "a&b c#d" } };
  assert.ok(moderationAppealUrl(awkward, "en").endsWith("a%26b%20c%23d"), "reserved characters stay encoded");
  assert.equal(moderationAppealUrl(notice("moderation_hidden"), "en"), `mailto:${MODERATION_APPEAL_EMAIL}`);
});

test("an approved notice shows the exact end time from the server and stays right after it passes", () => {
  const moment = (iso) =>
    new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const until = "2026-11-11T09:30:00.000Z";
  const base = { kind: "moderation_approved", moderation: { targetType: "spot", validUntil: until, canRetry: true } };
  const before = Date.parse("2026-11-08T12:00:00.000Z");
  const after = Date.parse("2026-11-12T12:00:00.000Z");
  const body = moderationNoticeText(base, "en", before).body;
  assert.ok(body.includes(moment(until)), "date and time");
  assert.match(body, /\d{2}:\d{2}/, "a time of day is shown");
  assert.doesNotMatch(body, /7 days/);
  assert.match(moderationNoticeText(base, "en", after).body, /ended .*\d{2}:\d{2}/);
  assert.match(moderationNoticeText(base, "pl", before).body, /Możesz go wysłać ponownie do .*\d{2}:\d{2}/);
  const gone = { ...base, moderation: { ...base.moderation, targetType: "reply", canRetry: false } };
  const goneText = moderationNoticeText(gone, "en", before).body;
  assert.match(goneText, /no longer available/);
  assert.doesNotMatch(goneText, /send it again/);
  const bare = { kind: "moderation_approved", moderation: {} };
  assert.equal(moderationNoticeText(bare, "en", before).body, "Your text was approved.");
});

test("the same-post warning follows the server flag, not the kind of text", () => {
  const until = "2026-11-11T09:30:00.000Z";
  const before = Date.parse("2026-11-08T12:00:00.000Z");
  const item = (targetType, samePost) => ({
    kind: "moderation_approved",
    moderation: { targetType, samePost, validUntil: until, canRetry: true },
  });
  for (const language of ["pl", "en"]) {
    const sameWord = language === "pl" ? /tym samym wpisie/ : /same post/;
    assert.match(moderationNoticeText(item("spot", true), language, before).body, sameWord, "an edit of a post");
    assert.match(moderationNoticeText(item("reply", true), language, before).body, sameWord);
    assert.doesNotMatch(moderationNoticeText(item("spot", false), language, before).body, sameWord, "a new post");
    assert.doesNotMatch(moderationNoticeText(item("reply", false), language, before).body, sameWord, "flag wins over kind");
    assert.doesNotMatch(moderationNoticeText(item("reply", undefined), language, before).body, sameWord);
  }
});

test("the notice text never names a reporter, a reason or a moderator", () => {
  for (const language of ["pl", "en"]) {
    for (const item of [
      notice("moderation_hidden"),
      notice("moderation_hidden", "reply"),
      notice("moderation_restored"),
      notice("moderation_approved", null),
    ]) {
      const text = JSON.stringify(moderationNoticeText(item, language)).toLowerCase();
      for (const word of ["reporter", "zgłasza", "moderator ", "reason", "powód"]) {
        assert.ok(!text.includes(word), `${word} in ${text}`);
      }
    }
  }
});

test("the inbox keeps moderation notices without a spot and still drops unknown spotless kinds", () => {
  const items = [
    { id: "hidden", kind: "moderation_hidden", spot: null },
    { id: "restored", kind: "moderation_restored", spot: null },
    { id: "approved", kind: "moderation_approved", spot: null },
    { id: "future", kind: "moderation_future", spot: null },
  ];
  assert.deepEqual(
    renderableNotifications(items, () => true).map((item) => item.id),
    ["hidden", "restored", "approved"],
  );
  assert.equal(isModerationNotification({ kind: "moderation_hidden" }), true);
  assert.equal(isModerationNotification({ kind: "operator_report" }), false);
});

test("a push with the notifications path opens the list and never a spot or the operator inbox", () => {
  assert.equal(NOTIFICATIONS_PUSH_PATH, "/notifications");
  assert.equal(isNotificationsPushData({ path: "/notifications", notificationId: "n1" }), true);
  for (const data of [null, "/notifications", {}, { path: "/notifications/x" }, { path: "/spots/a" }, { path: 5 }]) {
    assert.equal(isNotificationsPushData(data), false, JSON.stringify(data));
  }
  assert.equal(spotIdFromPushData({ path: "/notifications" }), null);
});

test("the list and mark-read requests opt in to moderation notices", () => {
  const api = read("../src/lib/api/accountApi.ts");
  assert.match(api, /includeOperator: includeOperator \|\| undefined, includeModeration: true, includeAccount: true/);
  assert.match(api, /`\/api\/notifications\$\{queryString\(\{ includeModeration: true, includeAccount: true, spotId, id \}\)\}`/);
});

test("both apps show the notice in the list and a push tap opens the list", () => {
  const sheet = read("../src/features/notifications/NotificationsSheet.tsx");
  const body = read("../src/features/notifications/ModerationNotice.tsx");
  const webSheet = read("../webapp/src/features/settings/NotificationsSheet.tsx");
  const webNotice = read("../webapp/src/features/settings/ModerationNotice.tsx");
  const css = read("../webapp/src/styles/notifications.css");
  const push = read("../src/features/notifications/usePushNotifications.ts");
  const detail = read("../src/features/map/spotDetail/useSpotDetail.ts");
  const webPush = read("../webapp/src/features/notifications/useWebPush.ts");
  const worker = read("../webapp/public/sw.js");
  const navigation = read("../src/features/map/feed/useFeedNavigation.ts");

  assert.match(sheet, /<ModerationNotice\b/);
  assert.match(sheet, /onOpenPost=\{\(\) => openNotification\(item\)\}/);
  assert.match(sheet, /isModerationNotification\(/);
  assert.match(webSheet, /<ModerationNotice\b/);
  assert.match(webSheet, /onOpenPost=\{\(\) => openNotification\(item\)\}/);
  assert.match(body, /Linking\.openURL\(moderationAppealUrl/);
  assert.match(body, /selectable/);
  assert.match(webNotice, /<a href=\{moderationAppealUrl\(item, language\)\}>/);
  // The row is a disclosure: one line of the decision, and a tap opens the
  // whole statement. The appeal link sits in the details, outside the button.
  assert.match(webNotice, /aria-expanded=\{open\}/);
  const rowEnd = webNotice.indexOf("</button>");
  assert.ok(rowEnd > 0 && webNotice.indexOf("<a href={moderationAppealUrl") > rowEnd, "the link is not nested in a button row");
  assert.match(webNotice, /className="notification-details" hidden=\{!open\}/);
  assert.match(css, /\.notification-notice\.open \.notification-caption,\s*\.notification-notice\.open \.notification-actor \{ white-space: normal;/);
  // The open statement: every sentence of the decision on its own line, then
  // labelled lines for the content, the appeal and the reference. Nothing clamped.
  assert.match(webNotice, /text\.parts\.slice\(1\)\.map/);
  assert.match(webNotice, /<dt>\{copy\.appeal\}<\/dt>/);
  assert.match(webNotice, /<dt>\{copy\.content\}<\/dt>/);
  assert.match(webNotice, /notification-reference-id">\{info\.reference\}/);
  for (const rule of [/\.notification-statement-line \{[^}]*\}/, /\.notification-facts dd \{[^}]*\}/]) {
    const found = css.match(rule)?.[0] ?? "";
    assert.ok(found && !/line-clamp|overflow: hidden/.test(found), "no clamp on the notice text");
  }
  assert.match(push + read("../src/features/notifications/pushTarget.ts"), /isNotificationsPushData\(data\)/);
  assert.match(detail, /onOpenNotifications: openNotifications/);
  assert.match(webPush, /NOTIFICATIONS_PUSH_PATH/);
  assert.match(worker, /NOTIFICATIONS_PATH = "\/notifications"/);
  assert.match(navigation, /api\.spots\s*\.get\(spotId/);
});

test("a slow notice spot fetch does not open the post after the person moved on", () => {
  const navigation = read("../src/features/map/feed/useFeedNavigation.ts");
  const open = navigation.slice(
    navigation.indexOf("const openNotificationSpot"),
    navigation.indexOf("const openHub"),
  );
  assert.match(open, /const requestId = \+\+spotRequestRef\.current;/);
  assert.match(
    open,
    /if \(requestId !== spotRequestRef\.current \|\| !notificationsOpenRef\.current\) return;\s+showNotificationSpot\(loaded, notification\.kind\);/,
  );
  assert.match(navigation, /notificationsOpenRef\.current = notificationsOpen;/);
  assert.match(
    navigation,
    /if \(notificationsOpenRef\.current && !notificationsOpen\) spotRequestRef\.current \+= 1;/,
    "closing the panel drops a fetch still in flight, so reopening it does not open the old post",
  );
});

test("operators can hold back the author notice on a hide, notifying by default", async () => {
  const api = read("../src/lib/api/adminApi.ts");
  const copy = read("../src/features/moderation/supportCopy.ts");

  assert.match(api, /notifyAuthor\?: false/);
  assert.equal((copy.match(/notifyAuthor:/g) ?? []).length, 2);

  const { reviewModerationItemRequest } = await import(
    "../src/features/moderation/reviewModerationItem.ts"
  );
  const sent = [];
  const admin = { reviewReport: async (_id, input) => sent.push(input) };
  const item = { id: "report-1", targetExists: true };
  const hide = { tab: "reports", item, action: "hide", note: "evidence" };
  await reviewModerationItemRequest(admin, hide);
  await reviewModerationItemRequest(admin, { ...hide, notifyAuthor: true });
  await reviewModerationItemRequest(admin, { ...hide, notifyAuthor: false });
  assert.equal("notifyAuthor" in sent[0], false);
  assert.equal("notifyAuthor" in sent[1], false);
  assert.equal(sent[2].notifyAuthor, false);
});

test("a notice's parts are its body as separate sentences, nothing more and nothing less", async () => {
  const { moderationNoticeText } = await import("../src/features/map/notifications/notificationInbox.ts");
  const hidden = moderationNoticeText(
    { kind: "moderation_hidden", moderation: { targetType: "spot", rule: "spam", automatedDetection: true, reference: "r1" } },
    "pl",
  );
  assert.ok(hidden.parts.length >= 3);
  assert.equal(hidden.parts.join(" "), hidden.body);
  const banned = moderationNoticeText({ kind: "account_restricted", moderation: { rule: "spam", facts: "spam w komentarzach" } }, "en");
  assert.equal(banned.parts.join(" "), banned.body);
});
