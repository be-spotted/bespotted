import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  certificatePolicyFailures,
  forbiddenAndroidArchiveEntries,
  has16KiBBundlePageAlignment,
  inspectElf64PageAlignment,
  isReservedOrPrivateHostname,
  isSafePublicHttpsUrl,
  native64BitLibraryEntries,
  normalizeCertificateSha256,
  parseBundletoolClasspath,
  parseCertificateSha256,
  releaseSourcePolicyFailures,
} from "../scripts/android-release-utils.mjs";

const fingerprint = Array.from({ length: 32 }, (_, index) => index.toString(16).padStart(2, "0")).join(":");
const certificate = `Owner: CN=Bespotted Upload\nCertificate fingerprints:\n SHA256: ${fingerprint}`;

function elf64WithLoadAlignment(alignment) {
  const buffer = Buffer.alloc(64 + 56);
  buffer.write("\x7fELF", 0, "binary");
  buffer[4] = 2;
  buffer[5] = 1;
  buffer.writeBigUInt64LE(64n, 32);
  buffer.writeUInt16LE(56, 54);
  buffer.writeUInt16LE(1, 56);
  buffer.writeUInt32LE(1, 64);
  buffer.writeBigUInt64LE(0n, 72);
  buffer.writeBigUInt64LE(0n, 80);
  buffer.writeBigUInt64LE(BigInt(alignment), 112);
  return buffer;
}

test("certificate SHA-256 policy pins production and permits explicit validation", () => {
  const normalized = fingerprint.replaceAll(":", "");
  assert.equal(normalizeCertificateSha256(fingerprint), normalized);
  assert.equal(parseCertificateSha256(certificate), normalized);
  assert.deepEqual(
    certificatePolicyFailures({
      certificateDetails: certificate,
      expectedFingerprint: fingerprint,
      validationOnly: false,
    }).failures,
    [],
  );
  assert.match(
    certificatePolicyFailures({
      certificateDetails: certificate,
      expectedFingerprint: "",
      validationOnly: false,
    }).failures[0],
    /requires BESPOTTED_ANDROID_EXPECTED_CERT_SHA256/,
  );
  assert.match(
    certificatePolicyFailures({
      certificateDetails: certificate,
      expectedFingerprint: "not-a-fingerprint",
      validationOnly: false,
    }).failures[0],
    /not a valid SHA-256/,
  );
  assert.match(
    certificatePolicyFailures({
      certificateDetails: certificate,
      expectedFingerprint: "ff".repeat(32),
      validationOnly: false,
    }).failures[0],
    /does not match/,
  );
  assert.deepEqual(
    certificatePolicyFailures({
      certificateDetails: certificate.replace("Bespotted Upload", "Android Debug"),
      expectedFingerprint: "",
      validationOnly: true,
    }).failures,
    [],
  );
});

test("publishable artifacts require an auditable production source", () => {
  assert.deepEqual(
    releaseSourcePolicyFailures({
      branch: "production",
      status: "",
      headOnMain: true,
    }),
    [],
  );
  const failures = releaseSourcePolicyFailures({
    branch: "fix/release-preflight",
    status: " M src/app.ts\n?? local.txt\n",
    headOnMain: false,
  });
  assert.equal(failures.length, 3);
  assert.match(failures[0], /production branch/);
  assert.match(failures[1], /clean Git worktree/);
  assert.match(failures[2], /local main branch/);
});

test("bundletool output helpers select exact bundle metadata", () => {
  assert.equal(parseBundletoolClasspath("warning\nBESPOTTED_BUNDLETOOL_CLASSPATH=/one.jar:/two.jar\n"), "/one.jar:/two.jar");
  assert.equal(has16KiBBundlePageAlignment('"alignment": "PAGE_ALIGNMENT_16K"'), true);
  assert.equal(has16KiBBundlePageAlignment('"alignment": "PAGE_ALIGNMENT_4K"'), false);
  assert.equal(has16KiBBundlePageAlignment('"other": "PAGE_ALIGNMENT_16K"'), false);
  assert.deepEqual(
    native64BitLibraryEntries(["base/lib/arm64-v8a/libapp.so", "base/lib/armeabi-v7a/libapp.so", "feature/lib/x86_64/libfeature.so", "BUNDLE-METADATA/lib/arm64-v8a/libapp.so.sym"].join("\n")),
    ["base/lib/arm64-v8a/libapp.so", "feature/lib/x86_64/libfeature.so"],
  );
});

test("release archive allows only the public Expo Updates root certificate", () => {
  assert.deepEqual(
    forbiddenAndroidArchiveEntries(
      [
        "base/assets/expo-root.pem",
        "base/assets/private-key.pem",
        "base/assets/.env.production",
        "base/assets/google-services.json",
      ].join("\n"),
    ),
    [
      "base/assets/private-key.pem",
      "base/assets/.env.production",
      "base/assets/google-services.json",
    ],
  );
});

test("release endpoints reject private and placeholder hosts", () => {
  assert.equal(isSafePublicHttpsUrl("https://api.bespotted.app"), true);
  assert.equal(isSafePublicHttpsUrl("http://api.bespotted.app"), false);
  assert.equal(isSafePublicHttpsUrl("https://api.example.invalid"), false);
  assert.equal(isSafePublicHttpsUrl("https://100.64.0.20"), false);
  assert.equal(isReservedOrPrivateHostname("clerk.bespotted.app"), false);
  assert.equal(isReservedOrPrivateHostname("127.0.0.1"), true);
});

test("ELF verifier requires 16 KiB-compatible 64-bit load segments", () => {
  const aligned = inspectElf64PageAlignment(elf64WithLoadAlignment(16_384));
  assert.equal(aligned.aligned, true);
  assert.equal(aligned.loadSegments[0].alignment, 16_384n);
  assert.equal(inspectElf64PageAlignment(elf64WithLoadAlignment(4_096)).aligned, false);
  assert.throws(() => inspectElf64PageAlignment(Buffer.from("not an elf")), /64-bit ELF/);
});

test("Expo config removes debug-only Android permissions from every build", () => {
  const config = readFileSync(new URL("../app.config.ts", import.meta.url), "utf8");
  assert.match(config, /["']android\.permission\.RECORD_AUDIO["']/);
  assert.match(config, /["']android\.permission\.SYSTEM_ALERT_WINDOW["']/);
  assert.match(config, /allowBackup:\s*false/);
  assert.match(config, /if \(!process\.env\[key\]\?\.trim\(\)\)/);
});

test("production prebuild and verifier reject stale and exported test components", () => {
  const build = readFileSync(
    new URL("../scripts/build-android-production.mjs", import.meta.url),
    "utf8",
  );
  const verifier = readFileSync(
    new URL("../scripts/check-android-release-manifest.mjs", import.meta.url),
    "utf8",
  );
  const plugin = readFileSync(
    new URL("../plugins/withProductionAndroidManifest.js", import.meta.url),
    "utf8",
  );
  const packageJson = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.match(build, /["']--clean["']/);
  assert.match(build, /BESPOTTED_IGNORE_LOCAL_ENV:\s*["']1["']/);
  assert.match(build, /BESPOTTED_PERFORMANCE_BUILD:[\s\S]*?["']0["']/);
  assert.match(build, /BESPOTTED_QA_RELEASE:[\s\S]*?["']0["']/);
  assert.match(build, /delete env\.EXPO_PUBLIC_ANDROID_API_HOST/);
  assert.match(build, /delete env\.EXPO_PUBLIC_ANDROID_API_PORT/);
  assert.match(build, /BESPOTTED_ANDROID_KEY_RECOVERY_CONFIRMED/);
  assert.match(build, /BESPOTTED_ALLOW_UNBACKED_SIGNING/);
  assert.match(verifier, /bespotted-load-test/);
  assert.match(verifier, /InstrumentationActivityInvoker/);
  assert.match(verifier, /allowBackup/);
  assert.match(verifier, /phx_/);
  assert.match(verifier, /expectedPermissions/);
  assert.match(verifier, /photon\.komoot\.io/);
  assert.match(verifier, /BESPOTTED_ANDROID_KEY_RECOVERY_CONFIRMED/);
  assert.match(verifier, /unused Solana wallet integration/);
  assert.match(verifier, /unused Play Install Referrer permission/);
  assert.match(plugin, /tools:node/);
  assert.match(plugin, /PreviewActivity/);
  assert.match(plugin, /android\.hardware\.camera/);
  assert.match(plugin, /android\.hardware\.location/);
  assert.match(plugin, /@solana-mobile\/mobile-wallet-adapter-protocol/);
  assert.match(plugin, /BIND_GET_INSTALL_REFERRER_SERVICE/);
  assert.match(plugin, /exclude group: "androidx\.test"/);
  assert.deepEqual(packageJson.expo?.autolinking?.android?.exclude, [
    "@solana-mobile/mobile-wallet-adapter-protocol",
  ]);
  assert.deepEqual(packageJson.expo?.autolinking?.ios?.exclude, [
    "@solana-mobile/mobile-wallet-adapter-protocol",
    "expo-dev-client",
    "expo-dev-launcher",
    "expo-dev-menu",
    "expo-dev-menu-interface",
    "@expo/log-box",
  ]);
});

test("production iOS removes unused permission and developer declarations", () => {
  const config = readFileSync(
    new URL("../app.config.ts", import.meta.url),
    "utf8",
  );
  const prebuildCheck = readFileSync(
    new URL("../scripts/check-ios-prebuild.mjs", import.meta.url),
    "utf8",
  );
  const plugin = readFileSync(
    new URL("../plugins/withProductionIosInfoPlist.js", import.meta.url),
    "utf8",
  );

  assert.match(config, /locationAlwaysAndWhenInUsePermission:\s*false/);
  assert.match(config, /locationAlwaysPermission:\s*false/);
  assert.match(config, /motionUsagePermission:\s*false/);
  assert.match(config, /faceIDPermission:\s*false/);
  assert.match(config, /deploymentTarget:\s*"17\.0"/);
  assert.match(prebuildCheck, /EXPO_PUBLIC_POSTHOG_API_KEY:\s*["']phc_/);
  assert.match(
    prebuildCheck,
    /EXPO_PUBLIC_POSTHOG_HOST:\s*["']https:\/\/eu\.i\.posthog\.com["']/,
  );
  assert.match(plugin, /delete infoPlist\.NSLocationAlwaysUsageDescription/);
  assert.match(plugin, /delete infoPlist\.NSMotionUsageDescription/);
  assert.match(plugin, /delete infoPlist\.NSFaceIDUsageDescription/);
  assert.match(plugin, /NSAllowsLocalNetworking = false/);
  assert.match(plugin, /_expo\._tcp/);
});

test("Clerk implementation telemetry is explicitly disabled", () => {
  const appRoot = readFileSync(
    new URL("../src/app/AppRoot.tsx", import.meta.url),
    "utf8",
  );
  assert.match(appRoot, /telemetry=\{false\}/);
});

test("the shipped Expo application explicitly targets Android and iOS", () => {
  const config = readFileSync(
    new URL("../app.config.ts", import.meta.url),
    "utf8",
  );
  assert.match(config, /platforms:\s*\["android", "ios"\]/);
  const pkg = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.equal(pkg.scripts.web, undefined);
  assert.equal(pkg.scripts.ios, "expo run:ios");
});

test("isolated performance builds are separate packages, debuggable only on request", () => {
  const config = readFileSync(new URL("../app.config.ts", import.meta.url), "utf8");
  const plugin = readFileSync(
    new URL("../plugins/withProductionAndroidManifest.js", import.meta.url),
    "utf8",
  );
  assert.match(config, /app\.bespotted\.mobile\.performance/);
  assert.match(plugin, /delete application\.\$\['android:debuggable'\]/);
  // Debuggable only on request: it slows the app, so frames are not measured with it.
  assert.match(plugin, /if \(bespottedPerformanceBuild && bespottedPerformanceDebuggable\) \{\s*debuggable true/);
  assert.match(plugin, /bespotted\.performanceDebuggable/);
  assert.match(plugin, /application\.profileable = \[\{ \$: \{ 'android:shell': 'true' \} \}\]/);
  assert.match(plugin, /bespotted\.performanceBuild/);
});
