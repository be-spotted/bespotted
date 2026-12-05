import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("../../tests/support/ts-extension-loader.mjs", import.meta.url);

const { COPY } = await import("../src/copy.ts");
const { itemFacts, itemLinks } = await import("../src/inbox/itemFacts.ts");
const { actionErrorText } = await import("../src/inbox/useItemActions.ts");
const { ApiRequestError } = await import("@shared/lib/api/ApiRequestError");

const values = (facts) => Object.fromEntries(facts.map((fact) => [fact.label, fact.value]));

test("a spot report shows its author, ids and a link to the post", () => {
  const item = {
    id: "r1",
    targetType: "spot",
    targetId: "spot/1",
    reason: "Spam",
    status: "pending",
    createdAt: "2026-11-15T10:00:00Z",
    targetAuthorId: "user_author",
    targetCreatedAt: "2026-11-14T09:00:00Z",
    targetExists: true,
    targetHidden: false,
  };
  const facts = values(itemFacts(item, "reports", COPY));
  assert.equal(facts[COPY.factAuthor], "user_author");
  assert.equal(facts[COPY.factTargetId], "spot/1");
  assert.equal(facts[COPY.factReportId], "r1");
  assert.equal(facts[COPY.factHiddenNow], COPY.factHiddenNo);
  assert.ok(facts[COPY.factPostedAt]);
  assert.deepEqual(itemLinks(item, "reports", COPY), [
    { label: COPY.openPost, href: "https://app.be-spotted.org/spots/spot%2F1" },
  ]);
});

test("a deleted account stays the placeholder the API returns, with no link", () => {
  const item = {
    id: "r2",
    targetType: "user",
    targetId: "deleted-account:r2",
    reason: "Inne",
    status: "pending",
    createdAt: "2026-11-15T10:00:00Z",
    targetAuthorId: null,
    targetExists: false,
    targetHidden: false,
  };
  const facts = values(itemFacts(item, "reports", COPY));
  assert.equal(facts[COPY.factTargetId], "deleted-account:r2");
  assert.equal(facts[COPY.factAuthor], undefined);
  assert.deepEqual(itemLinks(item, "reports", COPY), []);
});

test("replies, feedback and bans have facts but no post link", () => {
  const reply = { id: "r3", targetType: "reply", targetId: "reply1", reason: "Spam", status: "pending", createdAt: "2026-11-15T10:00:00Z", targetExists: true, targetHidden: false };
  assert.deepEqual(itemLinks(reply, "reports", COPY), []);
  const feedback = { id: "f1", userId: "user_x", category: "bug", message: "m", status: "pending", createdAt: "2026-11-15T10:00:00Z" };
  assert.equal(values(itemFacts(feedback, "feedback", COPY))[COPY.factAuthor], "user_x");
  const ban = { actionId: "a1", userId: "user_b", kind: "shadow", reason: "spam", note: "n", restrictedAt: "2026-11-15T10:00:00Z" };
  assert.equal(values(itemFacts(ban, "restricted", COPY))[COPY.factKind], COPY.accountShadowed);
});

test("a failed action shows the server's own text", () => {
  const conflict = new ApiRequestError({ message: "Niedozwolone przejście statusu: actioned -> dismissed.", status: 409, code: "conflict" });
  assert.equal(actionErrorText(conflict), conflict.message);
  assert.equal(actionErrorText(new Error("missing_rule")), COPY.missingRule);
  assert.equal(actionErrorText("boom"), COPY.actionFailed);
});
