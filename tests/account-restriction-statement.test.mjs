import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { createBespottedApiClient } = await import("../src/lib/api/client.ts");
const { accountRestrictionDialog } = await import(
  new URL("../src/features/moderation/accountRestrictionCopy.ts", import.meta.url).href
);
const { MODERATION_APPEAL_EMAIL, moderationAppealUrl, moderationNoticeText, renderableNotifications } =
  await import("../src/features/map/notifications/notificationInbox.ts");

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const DASHES = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);

const restriction = {
  reference: "decision-1",
  kind: "ban",
  restrictedAt: "2026-11-16T10:00:00Z",
  rule: "threats_harassment",
  legalBasis: null,
  facts: "Wysyłałeś groźby w trzech komentarzach",
  automatedDetection: false,
};

test("the statement names scope, duration, facts, rule, human decision and both appeal routes", () => {
  for (const language of ["pl", "en"]) {
    const dialog = accountRestrictionDialog(restriction, language, MODERATION_APPEAL_EMAIL);
    const text = `${dialog.title} ${dialog.message} ${dialog.appealLabel} ${dialog.closeLabel}`;
    assert.doesNotMatch(text, DASHES, language);
    assert.doesNotMatch(text, /!/, language);
    assert.match(dialog.message, /Wysyłałeś groźby w trzech komentarzach\./);
    assert.match(dialog.message, language === "pl" ? /Groźby, przemoc/ : /Threats, violence/);
    assert.match(dialog.message, language === "pl" ? /nie ma daty końca/ : /no end date/);
    assert.match(dialog.message, language === "pl" ? /bez użycia środków automatycznych/ : /without automated means/);
    assert.match(dialog.message, language === "pl" ? /Prezesa Urzędu Komunikacji Elektronicznej/ : /\(UKE\)/);
    assert.match(dialog.message, language === "pl" ? /przed sądem/ : /go to court/);
    assert.match(dialog.message, /decision-1/);
    assert.ok(dialog.message.includes(MODERATION_APPEAL_EMAIL));
    assert.match(dialog.appealUrl, /^mailto:.*decision-1$/);
  }
});

test("illegal content shows its legal basis and an old ban without a rule still has a ground", () => {
  const illegal = accountRestrictionDialog(
    { ...restriction, rule: "illegal_content", legalBasis: "art. 190 kk" },
    "pl",
    MODERATION_APPEAL_EMAIL,
  );
  assert.match(illegal.message, /treść nielegalna \(art\. 190 kk\)/);
  const legacy = accountRestrictionDialog(
    { ...restriction, rule: null, facts: null },
    "en",
    MODERATION_APPEAL_EMAIL,
  );
  assert.match(legacy.message, /did not meet the Bespotted rules/);
  assert.doesNotMatch(legacy.message, /What happened/);
});

test("account notices render with an appeal and the decision reference, the lifting without", () => {
  const item = {
    id: "n1",
    kind: "account_restricted",
    spot: null,
    moderation: { targetType: "account", reference: "decision-1", rule: "spam", facts: "Spam", automatedDetection: false },
  };
  for (const language of ["pl", "en"]) {
    const text = moderationNoticeText(item, language);
    assert.ok(text.appeal);
    assert.ok(text.referenceLabel);
    assert.match(moderationAppealUrl(item, language), /decision-1/);
    const lifted = moderationNoticeText({ kind: "account_restored", moderation: {} }, language);
    assert.equal(lifted.appeal, undefined);
    assert.doesNotMatch(`${lifted.title} ${lifted.body}`, DASHES);
  }
  assert.equal(renderableNotifications([item], () => true).length, 1);
});

test("a write refused for a banned account flags the error and calls the handler once", async () => {
  let calls = 0;
  const api = createBespottedApiClient({
    baseUrl: "https://api.test",
    refreshOnUnauthorized: false,
    getToken: async () => "jwt",
    onAccountRestricted: () => {
      calls += 1;
    },
    fetchImpl: async () =>
      new Response(
        JSON.stringify({ error: "Konto jest ograniczone.", code: "forbidden", accountRestricted: true }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      ),
  });
  const error = await api.spots.toggleLike("spot-1").catch((caught) => caught);
  assert.equal(error.code, "forbidden");
  assert.equal(error.accountRestricted, true);
  assert.equal(calls, 1);
});

test("both apps open the statement from the session and the operator forms require a rule", () => {
  assert.match(read("../src/features/map/screen/useMapScreenAccount.ts"), /onAccountRestricted: showAccountRestriction/);
  assert.match(
    read("../webapp/src/features/map/controller/useCoreController.ts"),
    /onAccountRestricted: showAccountRestriction/,
  );
  for (const form of ["../admin/src/decision/AccountForm.tsx"]) {
    assert.match(read(form), /hideGroundReady\(ground\)/, form);
  }
});
