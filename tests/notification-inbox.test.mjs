import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  NOTIFICATION_LIMIT,
  demoNotificationsFor,
  isOperatorNotification,
  markAllRead,
  operatorTabFor,
  readTargetFor,
  renderableNotifications,
  unreadCount,
  withoutNotifications,
} = await import("../src/features/map/notifications/notificationInbox.ts");

const spot = (id, authorId, extra = {}) => ({
  id,
  authorId,
  authorName: `Author ${authorId}`,
  authorAvatar: null,
  caption: id,
  createdAt: "2026-11-03T10:00:00.000Z",
  latitude: 52,
  longitude: 21,
  topics: "",
  isMeetup: false,
  ...extra,
});

test("demo notifications list followed authors' posts, never your own", () => {
  const items = demoNotificationsFor(
    [spot("a", "followed"), spot("b", "stranger"), spot("c", "followed", { mine: true })],
    new Set(["followed"]),
    new Map(),
  );
  assert.deepEqual(items.map((item) => item.id), ["demo-notification-a"]);
  assert.equal(items[0].kind, "followed_spot");
  assert.equal(items[0].readAt, null);
  assert.equal(items[0].spot.id, "a");
});

test("demo notifications keep the read time across recomputes and stop at the limit", () => {
  const many = Array.from({ length: NOTIFICATION_LIMIT + 5 }, (_, i) => spot(`s${i}`, "f"));
  const readAt = "2026-11-03T11:00:00.000Z";
  const items = demoNotificationsFor(many, new Set(["f"]), new Map([["demo-notification-s1", readAt]]));
  assert.equal(items.length, NOTIFICATION_LIMIT);
  assert.equal(items[1].readAt, readAt);
  assert.equal(items[0].readAt, null);
});

test("marking read keeps earlier read times and counts only unread items", () => {
  const items = [
    { id: "1", readAt: null },
    { id: "2", readAt: "2026-11-01T00:00:00.000Z" },
  ];
  assert.equal(unreadCount(items), 1);
  const marked = markAllRead(items, "2026-11-03T12:00:00.000Z");
  assert.deepEqual(marked.map((item) => item.readAt), [
    "2026-11-03T12:00:00.000Z",
    "2026-11-01T00:00:00.000Z",
  ]);
  assert.equal(marked[1], items[1]);
  assert.equal(unreadCount(marked), 0);
});

test("markAllRead with a spot id marks only that post's notifications", () => {
  const items = [
    { id: "1", spotId: "a", readAt: null },
    { id: "2", spotId: "b", readAt: null },
  ];
  const marked = markAllRead(items, "2026-11-03T12:00:00.000Z", "a");
  assert.deepEqual(marked.map((item) => item.readAt), ["2026-11-03T12:00:00.000Z", null]);
  assert.equal(marked[1], items[1]);
});

test("markAllRead with an id marks only that notification", () => {
  const items = [
    { id: "alert", spotId: null, readAt: null },
    { id: "other-alert", spotId: null, readAt: null },
    { id: "post", spotId: "a", readAt: null },
  ];
  const marked = markAllRead(items, "2026-11-03T12:00:00.000Z", undefined, "alert");
  assert.deepEqual(marked.map((item) => item.readAt), ["2026-11-03T12:00:00.000Z", null, null]);
  assert.equal(unreadCount(marked), 2);
});

test("a clicked notification is marked by its post, or by its id without one", () => {
  assert.deepEqual(readTargetFor({ id: "n1", spotId: "a" }), { spotId: "a" });
  assert.deepEqual(readTargetFor({ id: "alert", spotId: null }), { id: "alert" });
  assert.deepEqual(readTargetFor({ id: "notice" }), { id: "notice" });
  const items = [
    { id: "followed", spotId: "a", readAt: null },
    { id: "reply", spotId: "a", readAt: null },
    { id: "alert", spotId: null, readAt: null },
  ];
  const { spotId, id } = readTargetFor(items[0]);
  const marked = markAllRead(items, "2026-11-03T12:00:00.000Z", spotId, id);
  assert.deepEqual(marked.map((item) => !!item.readAt), [true, true, false]);
  const alert = readTargetFor(items[2]);
  assert.deepEqual(
    markAllRead(marked, "2026-11-03T12:01:00.000Z", alert.spotId, alert.id).map((item) => !!item.readAt),
    [true, true, true],
  );
});

test("operator alert kinds map to their inbox tab and nothing else does", () => {
  assert.equal(operatorTabFor("operator_report"), "reports");
  assert.equal(operatorTabFor("operator_feedback"), "feedback");
  assert.equal(operatorTabFor("operator_held"), "automated");
  for (const kind of ["followed_spot", "reply", "", "constructor", "__proto__", "operator_other"]) {
    assert.equal(operatorTabFor(kind), null, kind);
  }
  assert.equal(isOperatorNotification({ kind: "operator_report" }), true);
  assert.equal(isOperatorNotification({ kind: "followed_spot" }), false);
});

test("the inbox keeps operator alerts and drops unknown spotless kinds instead of crashing", () => {
  const alert = (id, kind) => ({ id, kind, spot: null, readAt: null });
  const withSpot = (id, kind, expiresAt) => ({ id, kind, spot: { id, expiresAt }, readAt: null });
  const items = [
    alert("report", "operator_report"),
    alert("feedback", "operator_feedback"),
    alert("future", "some_future_kind"),
    withSpot("post", "followed_spot", "2999-01-01T00:00:00.000Z"),
    withSpot("future-with-spot", "some_future_kind", "2999-01-01T00:00:00.000Z"),
    withSpot("expired", "followed_spot", "2000-01-01T00:00:00.000Z"),
  ];
  const kept = renderableNotifications(items, (spot) => spot.expiresAt > "2026");
  assert.deepEqual(kept.map((item) => item.id), ["report", "feedback", "post", "future-with-spot"]);
  assert.equal(unreadCount(kept), 4);
});

test("withoutNotifications drops only the removed ids and keeps the order", () => {
  const items = ["a", "b", "c"].map((id) => ({ id, kind: "followed_spot", readAt: null }));
  assert.deepEqual(
    withoutNotifications(items, new Set(["b"])).map((item) => item.id),
    ["a", "c"],
  );
  assert.equal(withoutNotifications(items, new Set()), items);
  assert.equal(unreadCount(withoutNotifications(items, new Set(["a", "c"]))), 1);
});

test("a row opened from the panel calms down, the others stay new, and Back keeps it", async () => {
  const { looksUnread, unreadIdsOf, withoutOpened } = await import(
    "../src/features/map/notifications/notificationInbox.ts"
  );
  const { readFileSync } = await import("node:fs");
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const items = [
    { id: "post-a", spotId: "a", readAt: null },
    { id: "reply-a", spotId: "a", readAt: null },
    { id: "post-b", spotId: "b", readAt: null },
    { id: "old", spotId: "c", readAt: "2026-11-01T10:00:00.000Z" },
  ];
  // Opening the panel: everything is marked read, so the badges drop at once,
  // but the rows that were waiting still look new.
  const fresh = unreadIdsOf(items);
  const opened = markAllRead(items, "2026-11-03T12:00:00.000Z");
  assert.equal(unreadCount(opened), 0);
  assert.deepEqual(opened.map((item) => looksUnread(item, fresh)), [true, true, true, false]);
  // Tapping the post's row calms it and the other row about the same post.
  const afterTap = withoutOpened(fresh, opened, opened[0]);
  assert.deepEqual(opened.map((item) => looksUnread(item, afterTap)), [false, false, true, false]);
  // A row that arrived while the panel was open is unread on the server too.
  const arrived = { id: "new", spotId: "d", readAt: null };
  assert.equal(looksUnread(arrived, afterTap), true);

  const hook = read("../src/features/map/notifications/useNotificationInbox.ts");
  const mark = hook.slice(hook.indexOf("const markNotificationRead"), hook.indexOf("// `null` removes"));
  // The tap updates local state at once and sends the read call when the row is unread.
  assert.match(mark, /setFreshNotificationIds\(\(previous\) => withoutOpened\(previous, notifications, item\)\)/);
  assert.match(mark, /if \(item\.readAt\) return;[\s\S]*void markNotificationsRead\(spotId, id\)/);
  assert.match(hook, /setFreshNotificationIds\(unreadIdsOf\(notifications\)\)/);
  // The state lives in the hook, and Back restores the panel with a plain
  // setter, so coming back neither forgets the tap nor re-marks the rows new.
  const scenes = read("../webapp/src/features/map/controller/backScenes.ts");
  assert.match(scenes, /sheet\.kind === "notifications"\) c\.setNotificationsOpen\(true\)/);
  assert.doesNotMatch(scenes, /openNotifications/);
  const sheet = read("../webapp/src/features/settings/NotificationsSheet.tsx");
  assert.doesNotMatch(sheet, /useState/);
  assert.match(sheet, /looksUnread\(item, ctx\.freshNotificationIds\) \? " unread"/);
  assert.match(read("../webapp/src/styles/notifications.css"), /\.notification-row\.unread \.notification-actor,/);
});

test("an opened row about a post leaves the list, notices and alerts stay", async () => {
  const { leavesListWhenOpened } = await import("../src/features/map/notifications/notificationInbox.ts");
  const { readFileSync } = await import("node:fs");
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  assert.equal(leavesListWhenOpened({ spot: spot("a", "followed") }), true);
  assert.equal(leavesListWhenOpened({ kind: "moderation_restored", moderation: { spotId: "a" } }), false);
  assert.equal(leavesListWhenOpened({ kind: "operator_report" }), false);

  const hook = read("../src/features/map/notifications/useNotificationInbox.ts");
  const opened = hook.slice(hook.indexOf("const markNotificationOpened"));
  assert.match(opened, /markNotificationRead\(item\);\s*if \(leavesListWhenOpened\(item\)\) void removeNotifications\(item\.id\)/);
  for (const sheet of ["../webapp/src/features/settings/NotificationsSheet.tsx", "../src/features/notifications/NotificationsSheet.tsx"]) {
    assert.match(read(sheet), /markNotificationOpened\((item|notification)\);/);
  }
});
