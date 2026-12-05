#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { createHash } from "node:crypto";

const PNG_SIGNATURE = "89504e470d0a1a0a";
const ROOT = process.cwd();
const releaseMode = process.argv.includes("--release");

function fail(message) {
  throw new Error(`Play Store assets: ${message}`);
}

function resolvedExpoConfig() {
  const expo = join(
    ROOT,
    "node_modules",
    ".bin",
    process.platform === "win32" ? "expo.cmd" : "expo",
  );
  const result = spawnSync(expo, ["config", "--json", "--type", "public"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    fail(`could not resolve the Expo config: ${result.stderr || result.stdout}`);
  }
  return JSON.parse(result.stdout);
}

function pngInfo(relativePath) {
  const path = join(ROOT, relativePath);
  if (!existsSync(path)) fail(`missing ${relativePath}`);
  const bytes = readFileSync(path);
  if (bytes.subarray(0, 8).toString("hex") !== PNG_SIGNATURE) {
    fail(`${relativePath} is not a PNG`);
  }
  if (bytes.subarray(12, 16).toString("ascii") !== "IHDR") {
    fail(`${relativePath} has no IHDR header`);
  }
  return {
    bitDepth: bytes[24],
    colorType: bytes[25],
    height: bytes.readUInt32BE(20),
    size: statSync(path).size,
    width: bytes.readUInt32BE(16),
  };
}

function requirePng(relativePath, expected) {
  const info = pngInfo(relativePath);
  for (const [key, value] of Object.entries(expected)) {
    if (info[key] !== value) {
      fail(`${relativePath} expected ${key}=${value}, received ${info[key]}`);
    }
  }
  return info;
}

const icon = requirePng("assets/store-icon-512x512.png", {
  bitDepth: 8,
  colorType: 6,
  height: 512,
  width: 512,
});
if (icon.size > 1024 * 1024) fail("store icon exceeds 1 MiB");

requirePng("assets/store-feature-1024x500.png", {
  bitDepth: 8,
  colorType: 2,
  height: 500,
  width: 1024,
});

const screenshotFiles = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return screenshotFiles(path);
    return extname(entry.name).toLowerCase() === ".png" ? [path] : [];
  });
const validateScreenshots = (screenshots) => {
  for (const file of screenshots) {
    const info = pngInfo(file);
    if (info.bitDepth !== 8 || info.colorType !== 2) {
      fail(`${file} must be an 8-bit RGB PNG without alpha`);
    }
    const longest = Math.max(info.width, info.height);
    const shortest = Math.min(info.width, info.height);
    if (shortest < 320 || longest > 3840 || longest > shortest * 2) {
      fail(`${file} has unsupported dimensions ${info.width}x${info.height}`);
    }
  }
};

const qaDirectory = join(ROOT, "docs/store/screenshots/qa-phone");
const qaScreenshots = existsSync(qaDirectory)
  ? screenshotFiles(qaDirectory)
      .map((path) => path.slice(ROOT.length + 1))
      .sort()
  : [];
validateScreenshots(qaScreenshots);

let releaseScreenshots = [];
if (releaseMode) {
  const releaseDirectory = join(ROOT, "docs/store/screenshots/release-phone");
  if (!existsSync(releaseDirectory)) {
    fail(
      "missing final release-phone screenshots; QA/offline-demo captures cannot be uploaded",
    );
  }
  releaseScreenshots = screenshotFiles(releaseDirectory)
    .map((path) => path.slice(ROOT.length + 1))
    .sort();
  if (releaseScreenshots.length < 4 || releaseScreenshots.length > 8) {
    fail("final release requires 4-8 phone screenshots");
  }
  if (releaseScreenshots.some((path) => /demo|offline|debug|\bqa\b/i.test(path))) {
    fail("final screenshot names cannot describe demo, offline, debug or QA data");
  }
  validateScreenshots(releaseScreenshots);

  const manifestPath = join(releaseDirectory, "release-manifest.json");
  if (!existsSync(manifestPath)) fail("missing release-phone/release-manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const expectedNames = releaseScreenshots.map((path) => path.split("/").at(-1));
  if (JSON.stringify(manifest.screenshots) !== JSON.stringify(expectedNames)) {
    fail("release screenshot manifest does not list the exact sorted PNG set");
  }
  if (manifest.source !== "play_generated_apk") {
    fail("release screenshots must come from a Play-generated APK");
  }
  if (!/^[0-9a-f]{40}$/.test(manifest.commit ?? "")) {
    fail("release screenshot manifest requires an exact 40-character commit");
  }
  if (!/^[0-9a-f]{64}$/.test(manifest.artifactSha256 ?? "")) {
    fail("release screenshot manifest requires the exact AAB SHA-256");
  }
  if (
    manifest.containsPrivateData !== false ||
    manifest.demoMode !== false ||
    manifest.debugBuild !== false ||
    manifest.analyticsConfigured !== true
  ) {
    fail("release screenshot manifest safety declarations are incomplete");
  }
  if (typeof manifest.deviceModel !== "string" || !manifest.deviceModel.trim()) {
    fail("release screenshot manifest requires the capture device model");
  }
  if (!Number.isFinite(Date.parse(manifest.capturedAt ?? ""))) {
    fail("release screenshot manifest requires an ISO capture timestamp");
  }

  const appConfig = resolvedExpoConfig();
  const versionName = appConfig.version;
  const versionCode = appConfig.android?.versionCode;
  if (manifest.versionName !== versionName || manifest.versionCode !== versionCode) {
    fail(
      `release screenshot manifest version ${manifest.versionName} (${manifest.versionCode}) does not match the resolved app config ${versionName} (${versionCode})`,
    );
  }
  const aabPath = join(
    ROOT,
    "android/app/build/outputs/bundle/release/app-release.aab",
  );
  if (!existsSync(aabPath)) fail("final AAB is missing for screenshot provenance check");
  const aabSha256 = createHash("sha256")
    .update(readFileSync(aabPath))
    .digest("hex");
  if (aabSha256 !== manifest.artifactSha256) {
    fail("release screenshot manifest does not match the final AAB");
  }
  const releaseStatus = readFileSync(join(ROOT, "docs/RELEASE_STATUS.md"), "utf8");
  if (
    !releaseStatus.includes(manifest.artifactSha256) ||
    !releaseStatus.includes(manifest.commit)
  ) {
    fail("RELEASE_STATUS.md does not record the screenshot AAB and commit");
  }
}

for (const language of ["pl", "en"]) {
  const listing = readFileSync(
    join(ROOT, `docs/store/listing/${language}/store-listing.md`),
    "utf8",
  );
  if (/\bTBD\b|\[[A-Z][A-Z _-]+\]/.test(listing)) {
    fail(`${language} listing contains a placeholder`);
  }
  if (!listing.includes("https://be-spotted.org/privacy/")) {
    fail(`${language} listing has no privacy URL`);
  }
  if (!listing.includes("https://be-spotted.org/terms/")) {
    fail(`${language} listing has no terms URL`);
  }
}

for (const page of ["privacy", "terms", "account-deletion", "child-safety"]) {
  const relativePath = `website/public/${page}/index.html`;
  const html = readFileSync(join(ROOT, relativePath), "utf8");
  if (/\bTBD\b|\[(?:CONTROLLER|LEGAL|DPO|PRIVACY|SUPPORT|ADDRESS)/i.test(html)) {
    fail(`${relativePath} contains a legal placeholder`);
  }
  if (!html.includes("kontakt@be-spotted.org")) {
    fail(`${relativePath} has no public contact`);
  }
}

if (releaseMode) {
  console.log(
    `Play Store release assets: OK (${releaseScreenshots.length} final Play-generated screenshots).`,
  );
} else {
  console.log(
    `Play Store base assets: OK (${qaScreenshots.length} QA-only screenshots excluded from final release).`,
  );
}
