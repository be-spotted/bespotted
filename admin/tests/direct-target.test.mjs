import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("../../tests/support/ts-extension-loader.mjs", import.meta.url);

const { parseTargetInput } = await import("../src/direct/targetInput.ts");
const { pageFromHash, hashForPage, inboxTabFromHash, hashForInboxTab } = await import("../src/shell/pages.ts");
const { COPY } = await import("../src/copy.ts");
const { hiddenFacts, spotFacts } = await import("../src/direct/targetFacts.ts");

const ID = "0f8b2c1e-1d2a-4f3b-9c4d-5e6f7a8b9c0d";

test("a post link always names a spot", () => {
  for (const link of [
    `https://app.be-spotted.org/spots/${ID}`,
    `https://app.be-spotted.org/spots/${ID}?ref=share`,
    `bespotted://spots/${ID}`,
    `  https://app.be-spotted.org/spots/${ID}/  `,
  ]) {
    assert.deepEqual(parseTargetInput(link, "reply"), { targetType: "spot", targetId: ID, fromLink: true }, link);
  }
});

test("a bare id takes the picked type; anything else is refused", () => {
  assert.deepEqual(parseTargetInput(ID, "reply"), { targetType: "reply", targetId: ID, fromLink: false });
  assert.deepEqual(parseTargetInput(` ${ID} `, "spot"), { targetType: "spot", targetId: ID, fromLink: false });
  for (const bad of ["", "   ", "https://app.be-spotted.org/profile/x", "not a link/at all", "a b", "x".repeat(129), "id?x=1"]) {
    assert.equal(parseTargetInput(bad, "spot"), null, bad);
  }
});

test("the panel page follows the URL hash and falls back to the inbox", () => {
  assert.equal(pageFromHash(""), "inbox");
  assert.equal(pageFromHash("#stats"), "stats");
  assert.equal(pageFromHash("#/places"), "places");
  assert.equal(pageFromHash("#nope"), "inbox");
  assert.equal(hashForPage("inbox"), "");
  assert.equal(hashForPage("actions"), "#actions");
});

test("an operator alert link opens its inbox queue", () => {
  assert.equal(pageFromHash("#inbox/feedback"), "inbox");
  assert.equal(inboxTabFromHash("#inbox/feedback"), "feedback");
  assert.equal(inboxTabFromHash("#/inbox/automated"), "automated");
  assert.equal(inboxTabFromHash(hashForInboxTab("reports")), "reports");
  for (const other of ["", "#inbox", "#inbox/nope", "#stats/feedback", "#feedback"]) {
    assert.equal(inboxTabFromHash(other), null, other);
  }
});

test("an anonymous post shows no author id, a hidden item shows where it came from", () => {
  const values = (facts) => Object.fromEntries(facts.map((fact) => [fact.label, fact.value]));
  const anonymous = values(
    spotFacts({ id: "s1", authorId: "", authorName: "Anonimowy wpis", createdAt: "2026-11-15T10:00:00Z" }, COPY),
  );
  assert.equal(anonymous[COPY.factAuthor], COPY.actionsAuthorAnonymous);
  assert.equal(anonymous[COPY.actionsAuthorName], undefined);
  const hidden = values(
    hiddenFacts(
      { actionId: "a", targetType: "reply", targetId: "r1", content: "x", authorId: "u1", reviewerNote: "spam", hiddenAt: "2026-11-15T10:00:00Z" },
      COPY,
    ),
  );
  assert.equal(hidden[COPY.factAuthor], "u1");
  assert.equal(hidden[COPY.actionsSource], COPY.actionsSourceHidden);
  assert.equal(hidden[COPY.factReportId], undefined);
});

const { ApiRequestError } = await import("@shared/lib/api/ApiRequestError");
const { loadTarget } = await import("../src/direct/loadTarget.ts");
const { adminSpotFacts, adminReplyFacts } = await import("../src/direct/targetFacts.ts");

const notFound = (code) => new ApiRequestError({ message: "x", status: 404, code });
const ADMIN_SPOT = {
  id: "s1",
  content: "followers only",
  visibility: "followers",
  isAnonymous: false,
  authorId: "u1",
  authorHandle: "poster",
  authorName: "Poster",
  authorRestricted: false,
  authorShadowed: false,
  createdAt: "2026-11-15T10:00:00Z",
  expiresAt: "2026-11-18T10:00:00Z",
  hidden: null,
};

function fakeClient({ adminSpot, adminReply, userSpot, userReplies, hidden = [] }) {
  const calls = [];
  const answer = (name, value) => async () => {
    calls.push(name);
    if (value instanceof Error) throw value;
    return value;
  };
  return {
    calls,
    admin: { spot: answer("admin.spot", adminSpot), reply: answer("admin.reply", adminReply), inbox: answer("inbox", hidden) },
    spots: { get: answer("spots.get", userSpot), replies: answer("spots.replies", userReplies) },
  };
}

test("the admin read loads a followers-only post even when the user read of its replies refuses", async () => {
  const client = fakeClient({ adminSpot: ADMIN_SPOT, userReplies: notFound("not_found") });
  const loaded = await loadTarget(client, { targetType: "spot", targetId: "s1", fromLink: false });
  assert.equal(loaded.source, "admin-spot");
  assert.equal(loaded.spot.content, "followers only");
  assert.deepEqual(loaded.replies, []);
  assert.deepEqual(client.calls, ["admin.spot", "spots.replies"]);
});

test("a reply id loads through the admin read with its post", async () => {
  const reply = { id: "r1", content: "hidden reply", authorId: "u2", authorRestricted: false, authorShadowed: false, createdAt: "2026-11-15T10:00:00Z", hidden: { actionId: "a", targetType: "reply", targetId: "r1", hiddenAt: "2026-11-15T11:00:00Z", rule: "spam", reviewerNote: "note", authorNotified: true }, spot: ADMIN_SPOT };
  const client = fakeClient({ adminReply: reply });
  const loaded = await loadTarget(client, { targetType: "reply", targetId: "r1", fromLink: false });
  assert.equal(loaded.source, "admin-reply");
  assert.deepEqual(client.calls, ["admin.reply"]);
  const facts = Object.fromEntries(adminReplyFacts(loaded.reply, COPY).map((fact) => [fact.label, fact.value]));
  assert.equal(facts[COPY.actionsHiddenRule], "Spam lub automatyzacja");
  assert.equal(facts[COPY.factReviewerNote], "note");
});

test("deleted content stops at the admin read; an older backend falls back to the old path", async () => {
  const gone = fakeClient({ adminSpot: notFound("not_found") });
  assert.deepEqual(await loadTarget(gone, { targetType: "spot", targetId: "s1", fromLink: false }), { source: "gone" });
  assert.deepEqual(gone.calls, ["admin.spot"]);

  const hiddenRow = { actionId: "a", targetType: "reply", targetId: "r1", content: "x", authorId: "u1", reviewerNote: "n", hiddenAt: "2026-11-15T10:00:00Z" };
  const old = fakeClient({ adminReply: notFound(null), hidden: [hiddenRow] });
  const loaded = await loadTarget(old, { targetType: "reply", targetId: "r1", fromLink: false });
  assert.equal(loaded.source, "hidden");
  assert.deepEqual(old.calls, ["admin.reply", "inbox"]);
});

test("an anonymous post in the admin read shows the account id and no handle or name", () => {
  const values = Object.fromEntries(
    adminSpotFacts({ ...ADMIN_SPOT, isAnonymous: true, visibility: "public", authorHandle: null, authorName: null }, COPY).map((fact) => [fact.label, fact.value]),
  );
  assert.equal(values[COPY.factAuthor], "u1");
  assert.equal(values[COPY.actionsAuthorHandle], undefined);
  assert.equal(values[COPY.actionsAuthorName], undefined);
  assert.equal(values[COPY.actionsAnonymous], COPY.actionsAnonymousYes);
});
