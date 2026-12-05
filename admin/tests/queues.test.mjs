import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("../../tests/support/ts-extension-loader.mjs", import.meta.url);

const { PAGE_LIMIT, countLabel, mergePages, nextCursor, queueCapped, queueCount, queuePath, toPage } =
  await import("../src/inbox/queues.ts");

const report = (index, extra = {}) => ({
  id: `report-${index}`,
  targetType: "spot",
  targetId: `spot-${index}`,
  reason: "Spam",
  status: "pending",
  createdAt: `2026-11-15T10:${String(index % 60).padStart(2, "0")}:00Z`,
  targetExists: true,
  targetHidden: false,
  priority: 2,
  ...extra,
});

test("every queue asks for the backend's maximum page", () => {
  for (const tab of ["reports", "automated", "feedback"]) {
    assert.match(queuePath(tab), new RegExp(`limit=${PAGE_LIMIT}`));
  }
  assert.equal(queuePath("hidden"), "/api/admin/moderation/hidden");
  assert.equal(queuePath("restricted"), "/api/admin/accounts/restricted");
});

test("only the reports queue pages with the three-part cursor", () => {
  const cursor = { priority: 1, createdAt: "2026-11-15T10:00:00+00:00", id: "a b" };
  const path = queuePath("reports", cursor);
  const params = new URL(path, "https://admin.test").searchParams;
  assert.equal(params.get("limit"), String(PAGE_LIMIT));
  assert.equal(params.get("cursorPriority"), "1");
  assert.equal(params.get("cursorAfter"), "2026-11-15T10:00:00+00:00");
  assert.equal(params.get("cursorId"), "a b");
  assert.equal(queuePath("automated", cursor), queuePath("automated"));
});

test("a full reports page continues after its last row", () => {
  const full = Array.from({ length: PAGE_LIMIT }, (_, index) => report(index));
  assert.deepEqual(nextCursor("reports", full), {
    priority: 2,
    createdAt: full[PAGE_LIMIT - 1].createdAt,
    id: `report-${PAGE_LIMIT - 1}`,
  });
  assert.equal(nextCursor("reports", full.slice(1)), null);
  assert.equal(nextCursor("automated", full), null);
  assert.equal(nextCursor("reports", full.map(({ priority: _priority, ...row }) => row)), null);
});

test("pages merge without duplicates and other queues report a cap", () => {
  const first = toPage("reports", [report(1), report(2)]);
  const second = toPage("reports", [report(2), report(3)]);
  assert.deepEqual(mergePages([first, second]).map((item) => item.id), ["report-1", "report-2", "report-3"]);
  assert.deepEqual(toPage("feedback", { error: "x" }), { items: [], next: null });
  const full = toPage("feedback", Array.from({ length: PAGE_LIMIT }, (_, index) => ({ id: `f${index}`, status: "pending" })));
  assert.equal(queueCapped("feedback", [full]), true);
  assert.equal(queueCapped("reports", [full]), false);
});

test("counts show new items and whether more exist", () => {
  const count = queueCount([report(1), report(2, { status: "reviewing" })], false);
  assert.deepEqual(count, { total: 2, fresh: 1, more: false });
  assert.equal(countLabel(count, "nowe"), "1 nowe / 2");
  assert.equal(countLabel({ total: 100, fresh: 0, more: true }, "nowe"), "100+");
  assert.equal(queueCount([{ actionId: "h1", hiddenAt: "2026-11-15T10:00:00Z" }], false).fresh, 0);
});
