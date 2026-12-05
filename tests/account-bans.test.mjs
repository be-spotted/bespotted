import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  availableActions,
  inboxTabs,
  isAccountAction,
  itemContent,
  itemStatus,
} = await import("../src/features/moderation/inboxModel.ts");
const { reviewModerationItemRequest } = await import("../src/features/moderation/reviewModerationItem.ts");
const { SUPPORT_COPY } = await import("../src/features/moderation/supportCopy.ts");

const report = (overrides = {}) => ({
  id: "report-1",
  targetType: "spot",
  targetId: "spot-1",
  reason: "abuse",
  status: "reviewing",
  createdAt: "2026-11-04T10:00:00Z",
  targetAuthorId: "author-1",
  targetExists: true,
  targetHidden: false,
  targetAuthorRestricted: false,
  ...overrides,
});

const restrictedAccount = {
  actionId: "action-1",
  userId: "author-1",
  reportId: "report-1",
  targetType: "spot",
  reason: "harassment",
  note: "three reports",
  restrictedAt: "2026-11-04T11:00:00Z",
};

test("ban controls appear only when the backend allows bans", () => {
  assert.deepEqual(availableActions(report(), "reports", false), ["hide", "dismiss"]);
  assert.deepEqual(availableActions(report(), "reports", true), ["hide", "dismiss", "ban"]);
  assert.deepEqual(
    availableActions(report({ targetType: "user" }), "reports", true),
    ["dismiss", "ban"],
  );
  assert.deepEqual(availableActions(restrictedAccount, "restricted", false), []);
  assert.deepEqual(availableActions(restrictedAccount, "restricted", true), ["unban"]);
  assert.equal(inboxTabs(false).includes("restricted"), false);
  assert.equal(inboxTabs(true).includes("restricted"), true);
});

test("ban needs a claimed report with an existing target and offers unban when restricted", () => {
  assert.deepEqual(availableActions(report({ status: "pending" }), "reports", true), ["claim"]);
  assert.deepEqual(
    availableActions(report({ targetExists: false }), "reports", true),
    ["dismiss"],
  );
  assert.deepEqual(
    availableActions(report({ targetAuthorRestricted: true }), "reports", true),
    ["hide", "dismiss", "unban"],
  );
  assert.equal(isAccountAction("ban"), true);
  assert.equal(isAccountAction("hide"), false);
});

test("restricted accounts list shows reason and status without the account identity", () => {
  assert.equal(itemContent(restrictedAccount, SUPPORT_COPY.pl), "harassment");
  assert.equal(itemStatus(restrictedAccount, SUPPORT_COPY.pl), SUPPORT_COPY.pl.accountRestricted);
  for (const source of [
    "../src/features/moderation/inboxModel.ts",
  ]) {
    const text = readFileSync(new URL(source, import.meta.url), "utf8");
    assert.doesNotMatch(text, /targetAuthorId|\.userId/, source);
  }
});

function fakeAdmin() {
  const calls = [];
  const record = (name) => async (...args) => {
    calls.push([name, ...args]);
  };
  return {
    calls,
    admin: {
      banReportAuthor: record("ban"),
      restoreAccount: record("restore"),
      reviewReport: record("review"),
      reviewCase: record("case"),
      restoreTarget: record("target"),
      reviewFeedback: record("feedback"),
    },
  };
}

test("ban and unban send the reason and note to the account routes", async () => {
  const { admin, calls } = fakeAdmin();
  await reviewModerationItemRequest(admin, {
    tab: "reports",
    item: report(),
    action: "ban",
    note: "evidence",
    reason: "  harassment ",
  });
  await reviewModerationItemRequest(admin, {
    tab: "reports",
    item: report({ targetAuthorRestricted: true }),
    action: "unban",
    note: "mistake",
    reason: "wrong account",
  });
  await reviewModerationItemRequest(admin, {
    tab: "restricted",
    item: restrictedAccount,
    action: "unban",
    note: "appeal",
    reason: "accepted",
  });
  assert.deepEqual(calls, [
    ["ban", "report-1", { reason: "harassment", note: "evidence" }],
    ["restore", "author-1", { reason: "wrong account", note: "mistake" }],
    ["restore", "author-1", { reason: "accepted", note: "appeal" }],
  ]);
});

test("existing report decisions still use the report review route", async () => {
  const { admin, calls } = fakeAdmin();
  await reviewModerationItemRequest(admin, {
    tab: "reports",
    item: report(),
    action: "hide",
    note: "hidden",
  });
  await reviewModerationItemRequest(admin, {
    tab: "reports",
    item: report(),
    action: "dismiss",
    note: "fine",
  });
  assert.deepEqual(calls, [
    ["review", "report-1", { status: "actioned", action: "hide_target", note: "hidden" }],
    ["review", "report-1", { status: "dismissed", note: "fine" }],
  ]);
  await assert.rejects(
    reviewModerationItemRequest(admin, {
      tab: "reports",
      item: report({ targetAuthorId: null }),
      action: "unban",
      note: "x",
      reason: "y",
    }),
  );
});

test("a report row under another tab sends nothing and fails instead of saving", async () => {
  const { admin, calls } = fakeAdmin();
  await assert.rejects(
    reviewModerationItemRequest(admin, {
      tab: "automated",
      item: report(),
      action: "hide",
      note: "late tab",
    }),
  );
  assert.deepEqual(calls, []);
});

test("the admin api targets the account restriction routes", () => {
  const api = readFileSync(new URL("../src/lib/api/adminApi.ts", import.meta.url), "utf8");
  assert.match(api, /account-restriction\/ban/);
  assert.match(api, /\/api\/admin\/accounts\/\$\{segment\(userId\)\}\/restriction/);
  assert.match(api, /restricted: "\/api\/admin\/accounts\/restricted"/);
});

test("ban copy exists in both languages without dashes", () => {
  const keys = [
    "ban", "unban", "banReason", "unbanReason", "banNote", "banConfirmTitle",
    "banConfirmBody", "unbanConfirmTitle", "unbanConfirmBody", "banConfirm",
    "unbanConfirm", "back", "restricted", "accountRestricted", "banBeforeHideHint",
  ];
  for (const language of ["pl", "en"]) {
    for (const key of keys) {
      const value = SUPPORT_COPY[language][key];
      assert.equal(typeof value, "string", `${language}.${key}`);
      assert.notEqual(value.trim(), "");
      assert.doesNotMatch(value, /[\u2013\u2014]/);
    }
  }
  assert.deepEqual(Object.keys(SUPPORT_COPY.pl).sort(), Object.keys(SUPPORT_COPY.en).sort());
});

test("a published self-harm alert can only be resolved, never approved or blocked", () => {
  const alert = {
    id: "case-1",
    actorUserId: "author-1",
    subjectType: "spot",
    subjectId: null,
    field: "caption",
    content: "Nie daję już rady",
    source: "self_harm_alert",
    status: "reviewing",
    createdAt: "2026-11-07T10:00:00Z",
  };
  assert.deepEqual(availableActions(alert, "automated"), ["resolve"]);
  assert.deepEqual(availableActions({ ...alert, source: "held_for_review" }, "automated"), [
    "approve",
    "confirm",
  ]);
});
