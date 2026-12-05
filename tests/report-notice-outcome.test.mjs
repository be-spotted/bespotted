import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { moderationAppealUrl, moderationNoticeText, isModerationNotification } = await import(
  "../src/features/map/notifications/notificationInbox.ts"
);
const { reportPayload, reportReady } = await import("../src/features/moderation/reportDraft.ts");
const { itemContext, itemDetails } = await import("../src/features/moderation/inboxModel.ts");
const { SUPPORT_COPY } = await import("../src/features/moderation/supportCopy.ts");
const { SAFETY_COPY } = await import("../src/i18n/copySafety.ts");

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const DASHES = /[\u2013\u2014]/;

const draft = (illegal) => ({
  targetType: "spot",
  targetId: "s1",
  title: "Zgłoś wpis",
  reason: illegal ? "Treść nielegalna" : "Spam",
  illegal,
});

test("an illegal content report needs an explanation and the good-faith box", () => {
  assert.equal(reportReady(draft(false), "", false), true);
  assert.equal(reportReady(draft(true), "za krótko", true), false);
  assert.equal(reportReady(draft(true), "Grozi konkretnej osobie.", false), false);
  assert.equal(reportReady(draft(true), "Grozi konkretnej osobie.", true), true);
});

test("the report sends the explanation only when there is one", () => {
  assert.deepEqual(reportPayload(draft(false), "   ", false), {
    targetType: "spot",
    targetId: "s1",
    reason: "Spam",
  });
  assert.deepEqual(reportPayload(draft(true), " Grozi konkretnej osobie. ", true), {
    targetType: "spot",
    targetId: "s1",
    reason: "Treść nielegalna",
    details: "Grozi konkretnej osobie.",
    illegal: true,
    goodFaith: true,
  });
  assert.equal(reportPayload(draft(false), "a".repeat(1200), false).details.length, 1000);
});

test("the reporter hears the outcome, with an appeal when the content stays", () => {
  const outcome = (moderation) => ({ kind: "report_outcome", moderation });
  assert.equal(isModerationNotification({ kind: "report_outcome" }), true);
  const hidden = moderationNoticeText(outcome({ outcome: "actioned", targetType: "reply" }), "pl");
  assert.equal(hidden.title, "Zgłoszenie rozpatrzone");
  assert.equal(hidden.body, "Zgłoszona odpowiedź została ukryta. Twoje zgłoszenie sprawdził moderator. Dziękujemy.");
  assert.equal(hidden.appeal, undefined);
  const restricted = moderationNoticeText(outcome({ outcome: "actioned", targetType: "user" }), "en");
  assert.equal(restricted.parts[0], "The account you reported was restricted.");

  const kept = outcome({ outcome: "dismissed", targetType: "spot", reference: "r-1" });
  const text = moderationNoticeText(kept, "pl");
  assert.equal(text.parts[0], "Zgłoszony wpis nie został ukryty.");
  assert.match(text.body, /sprawdził moderator/);
  assert.ok(text.appeal);
  assert.equal(text.referenceLabel, "Numer zgłoszenia: ");
  assert.match(
    decodeURIComponent(moderationAppealUrl(kept, "pl")),
    /subject=Odwołanie, numer zgłoszenia: r-1$/,
  );
  for (const language of ["pl", "en"]) {
    for (const value of ["actioned", "dismissed"]) {
      const notice = moderationNoticeText(outcome({ outcome: value, targetType: "spot" }), language);
      assert.doesNotMatch(`${notice.title} ${notice.body}`, DASHES);
    }
  }
});

test("the report reasons include illegal content and the new copy has no long dashes", () => {
  const keys = [
    "reportReasonIllegal",
    "reportDetailsLabel",
    "reportDetailsOptional",
    "reportDetailsRequired",
    "reportGoodFaith",
    "reportPrivacy",
    "reportSend",
  ];
  for (const language of ["pl", "en"]) {
    for (const key of keys) {
      assert.ok(SAFETY_COPY[language][key], `${language} ${key}`);
      assert.doesNotMatch(SAFETY_COPY[language][key], DASHES);
    }
  }
  const deletion = read("../backend/src/account_deletion.rs");
  for (const language of ["pl", "en"]) {
    assert.ok(deletion.includes(`'${SAFETY_COPY[language].reportReasonIllegal}'`));
  }
  const actions = read("../src/features/map/account/useAccountActions.ts");
  assert.match(actions, /t\.reportReasonIllegal/);
  assert.match(actions, /illegal: reason === t\.reportReasonIllegal/);
  assert.doesNotMatch(actions, /api\.account\.report/);
});

test("the outcome and its object lead the notice, so a cut line keeps them", () => {
  const notice = (moderation, language = "en") =>
    moderationNoticeText({ kind: "report_outcome", moderation }, language);
  const long = "olaf mi sie spuscil do kebaba i nie wrocil do domu";
  const kept = notice({ outcome: "dismissed", targetType: "spot", preview: long });
  assert.match(kept.parts[0], /^Not hidden: "olaf mi sie/);
  assert.equal(kept.quoted, true);
  assert.equal(notice({ outcome: "actioned", targetType: "reply", preview: "huh" }, "pl").parts[0], "Odpowiedź ukryta: „huh”.");
  for (const language of ["pl", "en"]) {
    for (const outcome of ["actioned", "dismissed"]) {
      for (const targetType of ["spot", "reply", "user"]) {
        const text = notice({ outcome, targetType }, language);
        assert.match(text.parts[0], language === "pl" ? /Zgłoszon/ : /you reported/, `${language} ${outcome} ${targetType}`);
        assert.ok(text.parts[1], "a person reviewed it");
      }
    }
  }
  const account = notice({ outcome: "dismissed", targetType: "user", preview: "someone" });
  assert.equal(account.quoted, false, "an account is named, its preview stays in the details");
});

test("operators see the explanation and the illegal flag", () => {
  for (const language of ["pl", "en"]) {
    const copy = SUPPORT_COPY[language];
    const report = {
      id: "r1",
      targetType: "spot",
      targetId: "s1",
      reason: "Treść nielegalna",
      status: "reviewing",
      createdAt: "2026-11-08T10:00:00Z",
      targetExists: true,
      targetHidden: false,
      details: "Grozi konkretnej osobie.",
      illegal: true,
    };
    assert.equal(
      itemContext(report, "reports", copy),
      `${copy.reportReason}: Treść nielegalna · spot · ${copy.illegalReport}`,
    );
    assert.equal(itemDetails(report, copy), `${copy.reportDetails}: Grozi konkretnej osobie.`);
    assert.equal(itemDetails({ ...report, details: null }, copy), null);
  }
});

test("both apps render the report sheet", () => {
  assert.match(read("../src/features/map/view/PortalHost.tsx"), /<ReportSheet ctx=\{ctx\} \/>/);
  assert.match(read("../webapp/src/features/map/PortalHost.tsx"), /<LazySheetSlot entry=\{LAZY_SHEETS\.report\} ctx=\{ctx\} \/>/);
  assert.match(
    read("../webapp/src/features/map/lazySheets.tsx"),
    /report: sheet\(\(\) => import\("\.\.\/moderation\/ReportSheet"\)\.then\(\(m\) => m\.ReportSheet\), \(ctx\) => Boolean\(ctx\.reportDraft\),/,
  );
  for (const path of [
    "../src/features/moderation/ReportSheet.tsx",
    "../webapp/src/features/moderation/ReportSheet.tsx",
  ]) {
    const source = read(path);
    assert.match(source, /reportReady\(draft, details, goodFaith\)/);
    assert.match(source, /t\.reportGoodFaith/);
  }
});
