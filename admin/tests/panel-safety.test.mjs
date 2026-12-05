import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { register } from "node:module";
import test from "node:test";

register("../../tests/support/ts-extension-loader.mjs", import.meta.url);

const root = new URL("..", import.meta.url).pathname;
const read = (file) => readFileSync(path.join(root, file), "utf8");
const sourceFiles = (dir) =>
  readdirSync(path.join(root, dir)).flatMap((name) => {
    const file = path.join(dir, name);
    return statSync(path.join(root, file)).isDirectory() ? sourceFiles(file) : [file];
  });

test("the page is not indexed and loads no analytics", () => {
  const html = read("index.html");
  assert.match(html, /<meta name="robots" content="noindex[^"]*"/);
  for (const file of ["package.json", "index.html", ...sourceFiles("src")]) {
    assert.doesNotMatch(read(file), /posthog|google-analytics|gtag\(/i, file);
  }
});

test("operator data never goes to browser storage", () => {
  for (const file of sourceFiles("src")) {
    assert.doesNotMatch(read(file), /localStorage|sessionStorage|indexedDB|persistQueryClient|createSyncStoragePersister/, file);
  }
});

test("the env example holds placeholders only", () => {
  const example = read(".env.example");
  assert.match(example, /VITE_CLERK_PUBLISHABLE_KEY=pk_test_xxx/);
  assert.doesNotMatch(example, /sk_(live|test)_|pk_live_[A-Za-z0-9]/);
});

test("a production build needs a live key and a same-origin or HTTPS API", async () => {
  const { checkAdminReleaseEnv } = await import("../scripts/releaseEnv.ts");
  assert.throws(() => checkAdminReleaseEnv({ VITE_CLERK_PUBLISHABLE_KEY: "pk_test_x" }), /pk_live_/);
  assert.throws(() => checkAdminReleaseEnv({ VITE_CLERK_PUBLISHABLE_KEY: "pk_live_x", VITE_API_URL: "http://127.0.0.1:8787" }), /HTTPS/);
  assert.throws(() => checkAdminReleaseEnv({ VITE_CLERK_PUBLISHABLE_KEY: "pk_live_x", ADMIN_BASE_PATH: "/admin" }), /slash/);
  assert.doesNotThrow(() => checkAdminReleaseEnv({ VITE_CLERK_PUBLISHABLE_KEY: "pk_live_x", VITE_API_URL: "" }));
});
