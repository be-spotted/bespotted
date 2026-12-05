import assert from "node:assert/strict";
import test from "node:test";

import { createAppQueryClient } from "../src/lib/query/queryClient.ts";
import { queryKeys } from "../src/lib/query/queryKeys.ts";

test("the shared query client never retries or refetches on its own", () => {
  const defaults = createAppQueryClient().getDefaultOptions();
  assert.equal(defaults.queries?.retry, false);
  assert.equal(defaults.queries?.refetchOnWindowFocus, false);
  assert.equal(defaults.queries?.refetchOnReconnect, false);
  assert.equal(defaults.mutations?.retry, false);
});

test("query keys are scoped to the signed-in account", () => {
  assert.notDeepEqual(queryKeys.adminStatus("user-a"), queryKeys.adminStatus("user-b"));
});

test("a failed admin status read surfaces as an error, not a retry", async () => {
  const client = createAppQueryClient();
  let calls = 0;
  await assert.rejects(
    client.fetchQuery({
      queryKey: queryKeys.adminStatus("user-a"),
      queryFn: async () => {
        calls += 1;
        throw new Error("offline");
      },
    }),
  );
  assert.equal(calls, 1);
});
