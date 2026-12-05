import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { spotWebLinkFor } from "../src/lib/deepLinks.ts";
import {
  OPEN_IN_APP_ENABLED,
  androidIntentUrlFor,
  isAndroidBrowser,
} from "../webapp/src/lib/appLink.ts";

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the app claims only the share host and the /spots/ path", () => {
  const config = source("app.config.ts");
  const share = new URL(spotWebLinkFor("x"));

  assert.match(config, new RegExp(`SHARE_LINK_HOST = "${share.hostname}"`));
  assert.match(config, /SHARE_LINK_PATH_PREFIX = "\/spots\/"/);
  assert.ok(share.pathname.startsWith("/spots/"));
  assert.match(config, /intentFilters: \[/);
  assert.match(config, /autoVerify: true/);
  assert.match(config, /scheme: "https",\s*host: SHARE_LINK_HOST,\s*pathPrefix: SHARE_LINK_PATH_PREFIX/);
  assert.match(config, /category: \["BROWSABLE", "DEFAULT"\]/);
  assert.match(config, /\.\.\.\(performanceBuild\s*\?\s*\{\}\s*:\s*\{\s*intentFilters/);
});

test("assetlinks.json has the Android App Links shape for the app package", () => {
  const links = JSON.parse(source("webapp/public/.well-known/assetlinks.json"));

  assert.ok(Array.isArray(links) && links.length >= 1);
  for (const entry of links) {
    assert.deepEqual(entry.relation, ["delegate_permission/common.handle_all_urls"]);
    assert.equal(entry.target.namespace, "android_app");
    assert.equal(entry.target.package_name, "app.bespotted.mobile");
    assert.ok(entry.target.sha256_cert_fingerprints.length >= 1);
    for (const fingerprint of entry.target.sha256_cert_fingerprints) {
      assert.match(fingerprint, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    }
  }
});

test("assetlinks.json lists the upload key documented in docs/DEVELOPMENT.md", () => {
  const [entry] = JSON.parse(source("webapp/public/.well-known/assetlinks.json"));
  const readmeLine = source("docs/DEVELOPMENT.md")
    .split("\n")
    .find((line) => line.includes("SHA-256:") && line.includes("67:AD"));
  assert.ok(readmeLine);
  assert.ok(entry.target.sha256_cert_fingerprints.some((key) => readmeLine.includes(key)));
});

test("the web open-in-app link is an Android intent that falls back to the install steps", () => {
  const url = androidIntentUrlFor("spot/1 a", "pl");
  assert.ok(url.startsWith("intent://spots/spot%2F1%20a#Intent;"));
  assert.ok(url.includes("scheme=bespotted;"));
  assert.ok(url.includes("package=app.bespotted.mobile;"));
  assert.ok(
    url.includes(
      "S.browser_fallback_url=https%3A%2F%2Fbe-spotted.org%2F%23android;end",
    ),
  );
  assert.ok(androidIntentUrlFor("x", "en").includes("be-spotted.org%2Fen%2F%23android;end"));
  assert.equal(
    isAndroidBrowser("Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Chrome/126"),
    false,
  );
  assert.equal(
    isAndroidBrowser("Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/126 Mobile"),
    true,
  );
  assert.equal(isAndroidBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)"), false);
  assert.equal(isAndroidBrowser("Mozilla/5.0 (X11; Linux x86_64) Firefox/126"), false);
});

test("the open-in-app link stays hidden until the app is public, then Android only", () => {
  const sheet = source("webapp/src/features/spots/SpotDetailSheet.tsx");
  const link = source("webapp/src/features/spots/OpenInAppLink.tsx");

  assert.equal(OPEN_IN_APP_ENABLED, false);
  assert.match(sheet, /<OpenInAppLink spotId=\{selected\.id\}/);
  assert.match(link, /if \(!OPEN_IN_APP_ENABLED\) return null;/);
  assert.match(link, /isAndroidBrowser\(navigator\.userAgent\)\) return null/);
});
