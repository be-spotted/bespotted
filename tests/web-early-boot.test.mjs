import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { bootTags, clerkFrontendApi, clerkJsUrl } = await import("../webapp/scripts/clerkBoot.ts");
const { CLERK_JS_VARIANT, CLERK_JS_VERSION } = await import("../webapp/src/lib/clerkJs.ts");

const html = readFileSync(new URL("../webapp/index.html", import.meta.url), "utf8");
const liveKey = `pk_live_${btoa("clerk.be-spotted.org$")}`;

test("the web Clerk host comes from the publishable key", () => {
  assert.equal(clerkFrontendApi(liveKey), "clerk.be-spotted.org");
  assert.equal(clerkFrontendApi("pk_test_xxx"), null);
  assert.equal(clerkFrontendApi(`pk_live_${btoa("evil.test\"><script>$")}`), null);
  assert.equal(clerkFrontendApi(undefined), null);
});

test("index.html starts the exact clerk-js the provider asks for", () => {
  const tags = bootTags({ publishableKey: liveKey, apiUrl: "https://api.be-spotted.org" });
  assert.match(CLERK_JS_VERSION, /^5\.\d+\.\d+$/);
  assert.equal(CLERK_JS_VARIANT, "headless");
  assert.equal(
    clerkJsUrl("clerk.be-spotted.org"),
    `https://clerk.be-spotted.org/npm/@clerk/clerk-js@${CLERK_JS_VERSION}/dist/clerk.headless.browser.js`,
  );
  assert.ok(tags.includes(`src="${clerkJsUrl("clerk.be-spotted.org")}"`));
  assert.match(tags, /<script async crossorigin="anonymous" data-clerk-js-script="true"/);
  assert.ok(tags.includes(`data-clerk-publishable-key="${liveKey}"`));
  assert.match(tags, /<link rel="preconnect" href="https:\/\/clerk\.be-spotted\.org" \/>/);
  assert.match(tags, /<link rel="preconnect" href="https:\/\/api\.be-spotted\.org" crossorigin \/>/);
  assert.match(tags, /<link rel="preconnect" href="https:\/\/api\.be-spotted\.org" \/>/);
  assert.doesNotMatch(tags, /sk_(live|test)_/);
  assert.match(html, /<!-- early-boot -->/);
});

test("boot tags stay out of local and keyless builds", () => {
  assert.equal(bootTags({ publishableKey: undefined, apiUrl: "http://127.0.0.1:8787" }), "");
  assert.equal(bootTags({ publishableKey: "pk_test_xxx", apiUrl: "not a url" }), "");
});
