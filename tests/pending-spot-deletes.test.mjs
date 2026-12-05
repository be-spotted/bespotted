import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_PENDING_SPOT_DELETES,
  parsePendingSpotDeleteIds,
  pendingSpotDeletesStoreKey,
  retryPendingSpotDeletes,
} from "../src/features/spots/pendingSpotDeletes.ts";

test("pending spot deletions are bounded, sanitized and account scoped", () => {
  assert.notEqual(
    pendingSpotDeletesStoreKey("pending", "user:a"),
    pendingSpotDeletesStoreKey("pending", "user:b"),
  );
  assert.deepEqual(
    [...parsePendingSpotDeleteIds(JSON.stringify([" a ", "", 7, "b", "a"]))],
    ["a", "b"],
  );
  const many = Array.from(
    { length: MAX_PENDING_SPOT_DELETES + 3 },
    (_, index) => `spot-${index}`,
  );
  assert.deepEqual(
    [...parsePendingSpotDeleteIds(JSON.stringify(many))],
    many.slice(-MAX_PENDING_SPOT_DELETES),
  );
  assert.deepEqual([...parsePendingSpotDeleteIds("not-json")], []);
});

test("pending spot deletions retry and treat an already missing spot as complete", async () => {
  const attempts = [];
  const remaining = await retryPendingSpotDeletes(
    new Set(["deleted", "missing", "offline"]),
    async (id) => {
      attempts.push(id);
      if (id === "missing") throw { status: 404 };
      if (id === "offline") throw new Error("offline");
    },
  );

  assert.deepEqual(attempts, ["deleted", "missing", "offline"]);
  assert.deepEqual([...remaining], ["offline"]);
});
