import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("../../tests/support/ts-extension-loader.mjs", import.meta.url);

const { clerkBootTags, clerkFrontendApi } = await import("../scripts/clerkBoot.ts");
const { CLERK_JS_VERSION } = await import("../src/clerkJs.ts");
const { COPY } = await import("../src/copy.ts");
const { PANEL_PAGES, hashForPage } = await import("../src/shell/pages.ts");

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const liveKey = `pk_live_${btoa("clerk.be-spotted.org$")}`;

test("the Clerk host comes from the publishable key", () => {
  assert.equal(clerkFrontendApi(liveKey), "clerk.be-spotted.org");
  assert.equal(clerkFrontendApi("pk_test_xxx"), null);
  assert.equal(clerkFrontendApi(`pk_live_${btoa("evil.test\"><script>$")}`), null);
  assert.equal(clerkFrontendApi(undefined), null);
});

test("index.html starts clerk-js the way the SDK would load it", () => {
  const tags = clerkBootTags(liveKey);
  assert.match(tags, /<link rel="preconnect" href="https:\/\/clerk\.be-spotted\.org" \/>/);
  assert.match(CLERK_JS_VERSION, /^5\.\d+\.\d+$/);
  assert.ok(tags.includes(`src="https://clerk.be-spotted.org/npm/@clerk/clerk-js@${CLERK_JS_VERSION}/dist/clerk.browser.js"`));
  assert.match(tags, /data-clerk-js-script="true"/);
  assert.match(tags, new RegExp(`data-clerk-publishable-key="${liveKey.replace(/[+/=]/g, "\\$&")}"`));
  assert.match(tags, /crossorigin="anonymous"/);
  assert.doesNotMatch(tags, /sk_(live|test)_/);
  assert.equal(clerkBootTags("pk_test_xxx"), "");
  assert.match(html, /<!-- clerk-boot -->/);
});

test("the static shell names the same pages as the top bar", () => {
  const labels = { inbox: COPY.navInbox, stats: COPY.navStats, actions: COPY.navActions, places: COPY.navPlaces, lab: COPY.navLab, hub: COPY.navHub };
  const links = [...html.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map((match) => [match[1], match[2]]);
  assert.deepEqual(
    links,
    PANEL_PAGES.map((page) => [hashForPage(page) || "%BASE_URL%", labels[page]]),
  );
  assert.ok(html.includes(`<span class="brand-sub">${COPY.panelTitle}</span>`));
  assert.ok(html.includes(`aria-label="${COPY.loading}"`));
});

test("the panel boots in the app's black theme unless the system asks for light", () => {
  assert.match(html, /<html lang="pl" data-theme="oled">/);
  assert.match(html, /light && light\.matches \? "light" : "oled"/);
  assert.doesNotMatch(html, /"dark"/);
});
