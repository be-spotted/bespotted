import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { createAdminApi } = await import("../src/lib/api/adminApi.ts");
const { withoutReplySubtree } = await import("../src/features/map/replies/replyLogic.ts");

function recordingAdmin() {
  const calls = [];
  const request = async (path, init) => {
    calls.push({ path, method: init?.method, body: init?.body ? JSON.parse(init.body) : null });
    return new Response("{}", { status: 200 });
  };
  return { admin: createAdminApi(request), calls };
}

test("direct hide and ban post the target, never an author id", async () => {
  const { admin, calls } = recordingAdmin();
  await admin.hideTarget({
    targetType: "spot",
    targetId: "spot-1",
    note: "seen in the feed",
    rule: "spam",
    notifyAuthor: false,
  });
  await admin.banContentAuthor({
    targetType: "reply",
    targetId: "reply-1",
    reason: "repeated spam",
    note: "seen in the feed",
  });
  assert.deepEqual(calls, [
    {
      path: "/api/admin/moderation/actions/hide",
      method: "POST",
      body: {
        targetType: "spot",
        targetId: "spot-1",
        note: "seen in the feed",
        rule: "spam",
        notifyAuthor: false,
      },
    },
    {
      path: "/api/admin/moderation/actions/ban-author",
      method: "POST",
      body: {
        targetType: "reply",
        targetId: "reply-1",
        reason: "repeated spam",
        note: "seen in the feed",
      },
    },
  ]);
});

test("a hidden reply takes its thread below it, and nothing else", () => {
  const replies = [
    { id: "root", parentReplyId: null },
    { id: "child", parentReplyId: "root" },
    { id: "grandchild", parentReplyId: "child" },
    { id: "other", parentReplyId: null },
    { id: "other-child", parentReplyId: "other" },
  ];
  assert.deepEqual(
    withoutReplySubtree(replies, "root").map((reply) => reply.id),
    ["other", "other-child"],
  );
  assert.deepEqual(
    withoutReplySubtree(replies, "other-child").map((reply) => reply.id),
    ["root", "child", "grandchild", "other"],
  );
});
