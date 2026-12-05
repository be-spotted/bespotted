import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { availableActions, itemContext } = await import("../src/features/moderation/inboxModel.ts");
const { SUPPORT_COPY } = await import("../src/features/moderation/supportCopy.ts");

const modelAlert = {
  id: "case-2",
  actorUserId: "author-1",
  subjectType: "spot",
  subjectId: null,
  field: "caption",
  content: "Mam coś na imprezę",
  source: "model_alert",
  status: "reviewing",
  createdAt: "2026-11-07T10:00:00Z",
};

test("a published model alert can only be resolved, never approved or blocked", () => {
  assert.deepEqual(availableActions(modelAlert, "automated"), ["resolve"]);
  assert.deepEqual(availableActions({ ...modelAlert, status: "pending" }, "automated"), ["claim"]);
});

test("each automatic case source shows its own label", () => {
  for (const language of ["pl", "en"]) {
    const copy = SUPPORT_COPY[language];
    const label = (source) => itemContext({ ...modelAlert, source }, "automated", copy);
    assert.equal(label("model_alert"), `spot · caption · ${copy.modelAlert}`);
    assert.equal(label("self_harm_alert"), `spot · caption · ${copy.selfHarm}`);
    assert.equal(label("crisis_held"), `spot · caption · ${copy.crisisHeld}`);
    assert.equal(label("automatic_block"), `spot · caption · ${copy.blocked}`);
    assert.equal(label("held_for_review"), `spot · caption · ${copy.unavailable}`);
    assert.equal(label("moderation_unavailable"), `spot · caption · ${copy.unavailable}`);
  }
});

test("a held crisis can be approved or confirmed like any held post", () => {
  assert.deepEqual(availableActions({ ...modelAlert, source: "crisis_held" }, "automated"), [
    "approve",
    "confirm",
  ]);
});

test("a published alert linked to a visible post can be hidden from the case", () => {
  const linked = { ...modelAlert, targetId: "spot-1", targetExists: true, targetHidden: false };
  assert.deepEqual(availableActions(linked, "automated"), ["hide", "resolve"]);
  assert.deepEqual(availableActions({ ...linked, source: "self_harm_alert" }, "automated"), [
    "hide",
    "resolve",
  ]);
  assert.deepEqual(availableActions({ ...linked, status: "pending" }, "automated"), ["claim"]);
  assert.deepEqual(availableActions({ ...linked, targetHidden: true }, "automated"), ["resolve"]);
  assert.deepEqual(availableActions({ ...linked, targetExists: false }, "automated"), ["resolve"]);
});

test("hiding from a case calls the case endpoint and keeps the notify choice", async () => {
  const { reviewModerationItemRequest } = await import(
    "../src/features/moderation/reviewModerationItem.ts"
  );
  const sent = [];
  const admin = {
    hideCaseTarget: async (id, input) => sent.push({ id, input }),
    reviewCase: async () => assert.fail("hide must not review the case"),
  };
  const item = { ...modelAlert, targetId: "spot-1", targetExists: true };
  const hide = { tab: "automated", item, action: "hide", note: "Groźba" };
  await reviewModerationItemRequest(admin, hide);
  await reviewModerationItemRequest(admin, { ...hide, notifyAuthor: false });
  assert.deepEqual(sent, [
    { id: "case-2", input: { note: "Groźba" } },
    { id: "case-2", input: { note: "Groźba", notifyAuthor: false } },
  ]);
});

test("an item hidden from a case shows the alert source instead of a report reason", () => {
  for (const language of ["pl", "en"]) {
    const copy = SUPPORT_COPY[language];
    const hidden = {
      actionId: "action-1",
      reportId: null,
      caseId: "case-2",
      targetType: "spot",
      targetId: "spot-1",
      content: "Tekst",
      authorId: "author-1",
      reportReason: null,
      caseSource: "model_alert",
      reviewerNote: "Groźba",
      hiddenAt: "2026-11-08T10:00:00Z",
    };
    assert.equal(itemContext(hidden, "hidden", copy), `${copy.modelAlert} · spot`);
    assert.equal(
      itemContext({ ...hidden, reportReason: "Spam", caseSource: null }, "hidden", copy),
      `${copy.reportReason}: Spam · spot`,
    );
  }
});
