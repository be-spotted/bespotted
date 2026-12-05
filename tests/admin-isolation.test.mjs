import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import { adminImports, findAdminImports } from "../scripts/check-admin-isolation.mjs";

const root = path.resolve(new URL("..", import.meta.url).pathname);

test("the user apps import nothing from the operator panel", () => {
  assert.deepEqual(findAdminImports(root), []);
});

test("the guard catches every way of reaching admin/", () => {
  const caught = (file, text) => adminImports(file, text, root);
  assert.deepEqual(caught("src/a.ts", 'import { x } from "../admin/src/copy";'), ["../admin/src/copy"]);
  assert.deepEqual(caught("webapp/src/a/b.tsx", 'export * from "../../../admin/src/App";'), ["../../../admin/src/App"]);
  assert.deepEqual(caught("src/a.ts", 'const m = await import("../admin/src/x");'), ["../admin/src/x"]);
  assert.deepEqual(caught("src/a.ts", 'import "../admin/src/styles.css";'), ["../admin/src/styles.css"]);
  assert.deepEqual(caught("src/a.ts", 'import { App } from "@admin/App";'), ["@admin/App"]);
  assert.deepEqual(caught("src/a.ts", 'import type {\n  Copy,\n} from "../admin/src/copy";'), ["../admin/src/copy"]);
});

test("the guard leaves ordinary imports alone", () => {
  const caught = (file, text) => adminImports(file, text, root);
  assert.deepEqual(caught("src/lib/api/client.ts", 'import { createAdminApi } from "./adminApi";'), []);
  assert.deepEqual(caught("webapp/src/x.ts", 'import { a } from "@shared/features/moderation/inboxModel";'), []);
  assert.deepEqual(caught("src/features/x.ts", 'import { a } from "../admin/thing";'), []);
});
