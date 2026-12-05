import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("all beta ownership roles belong to Adam Pisarczyk", () => {
  const runbook = source("docs/BETA_RUNBOOK.md");

  for (const role of [
    "Release owner",
    "Backend/database owner",
    "Mobile/store owner",
    "Safety/privacy owner",
  ]) {
    assert.ok(runbook.includes(`${role}: \`Adam Pisarczyk\``));
  }
  assert.match(runbook, /kontakt@be-spotted\.org/);
});

test("public Play legal pages are versioned and contain no placeholders", () => {
  for (const page of ["privacy", "terms", "account-deletion", "child-safety"]) {
    const html = source(`website/public/${page}/index.html`);
    assert.doesNotMatch(html, /\bTBD\b|\[(?:CONTROLLER|LEGAL|DPO|ADDRESS)/i);
    assert.match(html, /kontakt@be-spotted\.org/);
  }
  assert.match(source("website/public/privacy/index.html"), /PostHog EU/);
  assert.match(source("website/public/terms/index.html"), /Adam Pisarczyk/);
});

test("Play submission packet points to final public policy routes", () => {
  const submission = source("docs/store/PLAY_CONSOLE_SUBMISSION.md");
  const polishListing = source("docs/store/listing/pl/store-listing.md");
  const englishListing = source("docs/store/listing/en/store-listing.md");

  for (const content of [submission, polishListing, englishListing]) {
    assert.match(content, /https:\/\/be-spotted\.org\/privacy\//);
    assert.match(content, /https:\/\/be-spotted\.org\/terms\//);
  }
  assert.match(submission, /Contains ads: \*\*No\*\*/);
  assert.match(submission, /Intended audience: \*\*16\+ only\*\*/);
});

test("Play screenshot gate excludes QA captures and pins final provenance", () => {
  const checker = source("scripts/check-play-store-assets.mjs");
  const packageJson = JSON.parse(source("package.json"));

  assert.match(checker, /release-phone/);
  assert.match(checker, /play_generated_apk/);
  assert.match(checker, /artifactSha256/);
  assert.match(checker, /QA\/offline-demo captures cannot be uploaded/);
  assert.equal(
    packageJson.scripts["check:play-assets:release"],
    "node scripts/check-play-store-assets.mjs --release",
  );
});

test("legal acceptance opens the published documents and versions match the API", () => {
  const legalSheet = source("src/features/map/view/LegalSheet.tsx");
  const mobileController = source("src/features/map/legal/useLegalGate.ts");
  const acceptanceLoader = source("src/lib/accountLegal.ts");
  const backendLegal = source("backend/src/legal.rs");

  const links = source("src/features/map/legal/legalDocuments.ts");
  assert.match(legalSheet, /<LegalLinks language=\{language\} documents=\{DOCUMENTS\}/);
  assert.match(legalSheet, /\["terms", "privacy", "childSafety"\]/);
  assert.match(links, /https:\/\/be-spotted\.org\/terms\//);
  assert.match(links, /https:\/\/be-spotted\.org\/privacy\//);
  assert.match(links, /https:\/\/be-spotted\.org\/child-safety\//);
  assert.match(mobileController, /api\.account\.legalVersion\(\)/);
  assert.match(mobileController, /legalVersion: currentLegal\.legalVersion/);
  assert.match(mobileController, /privacyVersion: currentLegal\.privacyVersion/);
  assert.match(acceptanceLoader, /account\.legalVersion\(\)/);
  assert.match(acceptanceLoader, /const versionsCurrent/);
  assert.match(acceptanceLoader, /currentLegal !== null/);
  assert.match(acceptanceLoader, /openGate: currentLegal !== null/);
  assert.match(
    acceptanceLoader,
    /parsed\.privacyVersion \?\? parsed\.privacy_version/,
  );
  for (const name of ["CURRENT_LEGAL_VERSION", "CURRENT_PRIVACY_VERSION"]) {
    const client = acceptanceLoader.match(new RegExp(`${name} = "([^"]+)"`));
    const backend = backendLegal.match(new RegExp(`${name}: &str = "([^"]+)"`));
    assert.ok(client && backend, name);
    assert.equal(client[1], backend[1], name);
  }
});

test("Android release verifier enforces the current Play target API", () => {
  const verifier = source("scripts/check-android-release-manifest.mjs");

  assert.match(verifier, /targetSdkVersion/);
  assert.match(verifier, /target API 36/);
});
