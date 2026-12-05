import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  QUICK_NOTES,
  caseRule,
  quickAction,
  quickDecision,
  quickLabels,
  reportRule,
} = await import("../src/features/moderation/quickDecision.ts");
const { quickDecisionRequest } = await import("../src/features/moderation/reviewModerationItem.ts");
const { SUPPORT_COPY } = await import("../src/features/moderation/supportCopy.ts");
const { MODERATION_RULES } = await import("../src/features/moderation/moderationRules.ts");

const DASHES = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);

const report = (overrides = {}) => ({
  id: "report-1",
  targetType: "spot",
  targetId: "spot-1",
  reason: "Spam",
  status: "pending",
  createdAt: "2026-11-10T10:00:00Z",
  targetExists: true,
  targetHidden: false,
  ...overrides,
});

const moderationCase = (overrides = {}) => ({
  id: "case-1",
  actorUserId: "author-1",
  subjectType: "spot",
  field: "content",
  content: "text",
  source: "held_for_review",
  status: "pending",
  createdAt: "2026-11-10T10:00:00Z",
  targetId: null,
  targetExists: false,
  targetHidden: false,
  ...overrides,
});

const alertCase = (overrides = {}) =>
  moderationCase({ source: "model_alert", targetId: "spot-9", targetExists: true, ...overrides });

function fakeAdmin(failOn) {
  const calls = [];
  const record = (name) => async (...args) => {
    calls.push([name, ...args]);
    if (failOn === name) throw new Error("conflict");
  };
  return {
    calls,
    admin: {
      reviewReport: record("report"),
      reviewCase: record("case"),
      hideCaseTarget: record("hideCase"),
    },
  };
}

test("report reasons map to the rule they name, and only those", () => {
  assert.equal(reportRule(report({ reason: "Spam" })), "spam");
  assert.equal(reportRule(report({ reason: "Treść obraźliwa lub nękanie" })), "threats_harassment");
  assert.equal(reportRule(report({ reason: "Abusive content or harassment" })), "threats_harassment");
  assert.equal(
    reportRule(report({ reason: "Bezpieczeństwo dziecka lub wykorzystywanie seksualne" })),
    "child_safety",
  );
  assert.equal(reportRule(report({ reason: "Naruszenie prywatności" })), "exposing_people");
  assert.equal(reportRule(report({ reason: "Fałszywe informacje" })), null);
  assert.equal(reportRule(report({ reason: "Inne" })), null);
  assert.equal(reportRule(report({ reason: "własny powód" })), null);
  assert.equal(reportRule(report({ reason: "Treść nielegalna", illegal: true })), null);
  assert.equal(reportRule(report({ reason: "Spam", illegal: true })), null);
});

test("a model alert hides under the hate and harassment rule, a self-harm alert asks", () => {
  assert.equal(caseRule({ source: "model_alert" }), "threats_harassment");
  assert.equal(caseRule({ source: "self_harm_alert" }), null);
  for (const rule of ["spam", "threats_harassment", "child_safety", "exposing_people"]) {
    assert.ok(MODERATION_RULES.includes(rule));
  }
});

test("which items offer the quick buttons", () => {
  assert.deepEqual(quickDecision(report(), "reports"), {
    kind: "published",
    targetType: "spot",
    ok: "dismiss",
    rule: "spam",
  });
  assert.equal(quickDecision(report({ status: "reviewing", targetType: "reply" }), "reports").targetType, "reply");
  assert.equal(quickDecision(report({ targetType: "user" }), "reports"), null);
  assert.equal(quickDecision(report({ targetExists: false }), "reports"), null);
  assert.equal(quickDecision(report({ targetHidden: true }), "reports"), null);
  assert.equal(quickDecision(report({ status: "actioned" }), "reports"), null);

  for (const source of ["held_for_review", "crisis_held", "moderation_unavailable", "automatic_block"]) {
    assert.deepEqual(quickDecision(moderationCase({ source }), "automated"), { kind: "held", ok: "approve" });
  }
  assert.equal(quickDecision(moderationCase({ source: "automatic_block", field: "media" }), "automated"), null);
  assert.equal(quickDecision(moderationCase({ status: "approved" }), "automated"), null);

  assert.deepEqual(quickDecision(alertCase(), "automated"), {
    kind: "published",
    targetType: "spot",
    ok: "resolve",
    rule: "threats_harassment",
  });
  assert.equal(quickDecision(alertCase({ source: "self_harm_alert" }), "automated").rule, null);
  assert.equal(quickDecision(alertCase({ targetExists: false }), "automated"), null);
  assert.equal(quickDecision(alertCase({ targetHidden: true }), "automated"), null);

  const feedback = { id: "f", userId: "u", category: "bug", message: "m", status: "pending", createdAt: "" };
  assert.equal(quickDecision(feedback, "feedback"), null);
  const hidden = {
    actionId: "a", targetType: "spot", targetId: "s", content: "c", authorId: "u",
    reviewerNote: "n", hiddenAt: "",
  };
  assert.equal(quickDecision(hidden, "hidden"), null);
});

test("OK and Not OK keep the meanings of the existing actions", () => {
  const held = quickDecision(moderationCase(), "automated");
  assert.equal(quickAction(held, "ok"), "approve");
  assert.equal(quickAction(held, "notOk"), "confirm");
  const alert = quickDecision(alertCase(), "automated");
  assert.equal(quickAction(alert, "ok"), "resolve");
  assert.equal(quickAction(alert, "notOk"), "hide");
  const reported = quickDecision(report(), "reports");
  assert.equal(quickAction(reported, "ok"), "dismiss");
  assert.equal(quickAction(reported, "notOk"), "hide");
});

test("a pending report is claimed, then dismissed with the quick note", async () => {
  const { admin, calls } = fakeAdmin();
  const item = report();
  await quickDecisionRequest(admin, { tab: "reports", item, decision: quickDecision(item, "reports"), verdict: "ok" });
  assert.deepEqual(calls, [
    ["report", "report-1", { status: "reviewing" }],
    ["report", "report-1", { status: "dismissed", note: QUICK_NOTES.ok }],
  ]);
});

test("a report already in review is hidden at once under the mapped rule", async () => {
  const { admin, calls } = fakeAdmin();
  const item = report({ status: "reviewing" });
  await quickDecisionRequest(admin, {
    tab: "reports",
    item,
    decision: quickDecision(item, "reports"),
    verdict: "notOk",
    ground: { rule: "spam" },
  });
  assert.deepEqual(calls, [
    ["report", "report-1", { status: "actioned", action: "hide_target", note: QUICK_NOTES.notOk, rule: "spam" }],
  ]);
});

test("held text is approved or confirmed, an alert target is hidden", async () => {
  const first = fakeAdmin();
  const held = moderationCase();
  await quickDecisionRequest(first.admin, {
    tab: "automated", item: held, decision: quickDecision(held, "automated"), verdict: "ok",
  });
  await quickDecisionRequest(first.admin, {
    tab: "automated", item: { ...held, status: "reviewing" }, decision: quickDecision(held, "automated"), verdict: "notOk",
  });
  assert.deepEqual(first.calls, [
    ["case", "case-1", { status: "reviewing" }],
    ["case", "case-1", { status: "approved", note: QUICK_NOTES.ok }],
    ["case", "case-1", { status: "confirmed", note: QUICK_NOTES.notOk }],
  ]);

  const second = fakeAdmin();
  const alert = alertCase();
  await quickDecisionRequest(second.admin, {
    tab: "automated",
    item: alert,
    decision: quickDecision(alert, "automated"),
    verdict: "notOk",
    ground: { rule: "threats_harassment" },
  });
  assert.deepEqual(second.calls, [
    ["case", "case-1", { status: "reviewing" }],
    ["hideCase", "case-1", { note: QUICK_NOTES.notOk, rule: "threats_harassment" }],
  ]);
});

test("a failed claim stops before any decision, and a hide never goes without a rule", async () => {
  const { admin, calls } = fakeAdmin("report");
  const item = report();
  await assert.rejects(
    quickDecisionRequest(admin, { tab: "reports", item, decision: quickDecision(item, "reports"), verdict: "ok" }),
  );
  assert.equal(calls.length, 1);

  const other = fakeAdmin();
  await assert.rejects(
    quickDecisionRequest(other.admin, {
      tab: "reports", item, decision: quickDecision(item, "reports"), verdict: "notOk",
    }),
    /missing_rule/,
  );
  assert.deepEqual(other.calls, []);
});

test("quick copy exists in both languages, names the outcome and has no long dashes", () => {
  for (const language of ["pl", "en"]) {
    const copy = SUPPORT_COPY[language];
    const keys = [
      "quickOkPublished", "quickOkHeld", "quickNotOkSpot",
      "quickNotOkReply", "quickNotOkHeld", "quickRule", "quickSavedOk", "quickSavedHidden", "quickSavedHeld",
    ];
    for (const key of keys) {
      assert.ok(copy[key], `${language} ${key}`);
      assert.doesNotMatch(copy[key], DASHES);
    }
    const published = quickLabels(quickDecision(report({ targetType: "reply" }), "reports"), copy);
    assert.ok(published.ok.startsWith("OK"));
    assert.ok(published.notOk.startsWith(language === "pl" ? "Nie OK" : "Not OK"));
    assert.equal(published.notOk, copy.quickNotOkReply);
    const held = quickLabels(quickDecision(moderationCase(), "automated"), copy);
    assert.equal(held.notOk, copy.quickNotOkHeld);
    const judged = moderationCase({ targetId: "spot-9", targetExists: true, targetHidden: true });
    const hidden = quickLabels(quickDecision(judged, "automated"), copy);
    assert.equal(hidden.ok, copy.quickOkRestore);
    assert.equal(hidden.notOk, copy.quickNotOkHidden);
  }
  for (const note of Object.values(QUICK_NOTES)) {
    assert.ok(note.length >= 2 && note.length <= 500);
    assert.doesNotMatch(note, DASHES);
  }
});
