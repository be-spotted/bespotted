import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { moderationNoticeText } = await import("../src/features/map/notifications/notificationInbox.ts");
const {
  hideGroundPayload,
  hideGroundReady,
  MODERATION_RULES,
  RULE_LABELS,
} = await import("../src/features/moderation/moderationRules.ts");
const { reviewModerationItemRequest } = await import("../src/features/moderation/reviewModerationItem.ts");

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const hidden = (moderation) => ({ kind: "moderation_hidden", moderation });

test("the app and the backend list the same rules", () => {
  const backend = read("../backend/src/moderation_grounds.rs");
  const migration = read("../backend/migrations/20261108110000_moderation_action_ground.sql");
  for (const rule of MODERATION_RULES) {
    assert.match(backend, new RegExp(`"${rule}"`), rule);
    assert.match(migration, new RegExp(`'${rule}'`), rule);
  }
  assert.equal(MODERATION_RULES.length, 14);
});

test("every rule has a Polish and an English label without long dashes", () => {
  for (const language of ["pl", "en"]) {
    for (const rule of MODERATION_RULES) {
      const label = RULE_LABELS[language][rule];
      assert.ok(label, `${language} ${rule}`);
      assert.doesNotMatch(label, /[\u2013\u2014]/);
    }
  }
});

test("a hide notice states what was hidden, the rule, how it was found and who decided", () => {
  const pl = moderationNoticeText(
    hidden({ targetType: "spot", reference: "s1", rule: "spam", automatedDetection: false }),
    "pl",
  );
  assert.equal(
    pl.body,
    "Moderator ukrył ten wpis. Inne osoby już go nie widzą. Powód: narusza zasadę Regulaminu „Spam lub automatyzacja”. Treść zgłosił inny użytkownik. Decyzję podjął człowiek.",
  );
  assert.ok(pl.appeal);
  const en = moderationNoticeText(
    hidden({ targetType: "reply", rule: "threats_harassment", automatedDetection: true }),
    "en",
  );
  assert.equal(
    en.body,
    'A moderator hid this reply. Other people can no longer see it. Reason: it breaks the Terms rule "Threats, violence, harassment or hate". An automatic system flagged it. A person made the decision.',
  );
  for (const text of [pl.body, en.body]) assert.doesNotMatch(text, /[\u2013\u2014]/);
});

test("illegal content names its legal basis", () => {
  const notice = moderationNoticeText(
    hidden({ targetType: "spot", rule: "illegal_content", legalBasis: "art. 190 kk" }),
    "pl",
  );
  assert.match(notice.body, /Powód: treść jest nielegalna \(art\. 190 kk\)\./);
});

test("a notice from before rules were stored keeps the general sentence", () => {
  const notice = moderationNoticeText(hidden({ targetType: "spot", rule: null }), "pl");
  assert.equal(
    notice.body,
    "Po sprawdzeniu moderacja ukryła ten wpis, bo nie spełnia zasad Bespotted.",
  );
  const unknown = moderationNoticeText(hidden({ targetType: "spot", rule: "newer_rule" }), "en");
  assert.match(unknown.body, /does not meet the Bespotted rules/);
});

test("a hide needs a rule, and illegal content also needs a legal basis", () => {
  assert.equal(hideGroundReady({}), false);
  assert.equal(hideGroundReady({ rule: "spam" }), true);
  assert.equal(hideGroundReady({ rule: "illegal_content" }), false);
  assert.equal(hideGroundReady({ rule: "illegal_content", legalBasis: " a " }), false);
  assert.equal(hideGroundReady({ rule: "illegal_content", legalBasis: "art. 190 kk" }), true);
  assert.deepEqual(hideGroundPayload({ rule: "spam", legalBasis: "dropped" }), { rule: "spam" });
  assert.deepEqual(hideGroundPayload({ rule: "illegal_content", legalBasis: " art. 190 kk " }), {
    rule: "illegal_content",
    legalBasis: "art. 190 kk",
  });
});

test("both hide paths send the chosen rule", async () => {
  const sent = [];
  const admin = {
    reviewReport: async (id, input) => sent.push({ id, input }),
    hideCaseTarget: async (id, input) => sent.push({ id, input }),
  };
  const ground = { rule: "illegal_content", legalBasis: "art. 190 kk" };
  await reviewModerationItemRequest(admin, {
    tab: "reports",
    item: { id: "report-1", targetExists: true },
    action: "hide",
    note: "Dowód",
    ground,
  });
  await reviewModerationItemRequest(admin, {
    tab: "automated",
    item: { id: "case-1", source: "model_alert", targetId: "s1", targetExists: true },
    action: "hide",
    note: "Dowód",
    notifyAuthor: false,
    ground: { rule: "spam" },
  });
  assert.deepEqual(sent, [
    {
      id: "report-1",
      input: {
        status: "actioned",
        action: "hide_target",
        note: "Dowód",
        rule: "illegal_content",
        legalBasis: "art. 190 kk",
      },
    },
    { id: "case-1", input: { note: "Dowód", rule: "spam", notifyAuthor: false } },
  ]);
});

