import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import {
  isProductionFromPublishableKey,
  isPublishableKey,
  parsePublishableKey,
} from "@clerk/shared/keys";
import {
  certificatePolicyFailures,
  forbiddenAndroidArchiveEntries,
  has16KiBBundlePageAlignment,
  inspectElf64PageAlignment,
  isReservedOrPrivateHostname,
  isSafePublicHttpsUrl,
  native64BitLibraryEntries,
  parseBundletoolClasspath,
  readReleaseSourceState,
  releaseSourcePolicyFailures,
} from "./android-release-utils.mjs";

const root = process.cwd();
const bundlePath = path.resolve(
  root,
  process.env.BESPOTTED_ANDROID_BUNDLE_PATH ??
    "android/app/build/outputs/bundle/release/app-release.aab",
);
const classpathBridge = path.join(root, "scripts/android-bundletool-classpath.gradle");
const debugValidation = process.env.BESPOTTED_ALLOW_DEBUG_SIGNING === "1";
const unbackedValidation =
  process.env.BESPOTTED_ALLOW_UNBACKED_SIGNING === "1";

const forbiddenPatterns = [
  { label: "debug overlay permission", pattern: /SYSTEM_ALERT_WINDOW/ },
  { label: "record audio permission", pattern: /RECORD_AUDIO/ },
  { label: "cleartext traffic", pattern: /usesCleartextTraffic="true"/ },
  { label: "debuggable application", pattern: /android:debuggable/ },
  { label: "Expo dev-client deep link", pattern: /exp\+bespotted/ },
  { label: "Expo dev launcher module", pattern: /expo\.modules\.devlauncher|expo-dev-launcher/ },
  { label: "Expo dev menu module", pattern: /expo\.modules\.devmenu|expo-dev-menu/ },
  { label: "Expo dev client module", pattern: /expo-dev-client/ },
  { label: "load-test deep link", pattern: /bespotted-load-test/ },
  { label: "unused Solana wallet integration", pattern: /solana-wallet|solanamobile/i },
  {
    label: "unused Play Install Referrer permission",
    pattern: /BIND_GET_INSTALL_REFERRER_SERVICE/,
  },
  {
    label: "Compose preview activity",
    pattern: /androidx\.compose\.ui\.tooling\.PreviewActivity/,
  },
  {
    label: "Android instrumentation test activity",
    pattern: /androidx\.test\.core\.app\.InstrumentationActivityInvoker/,
  },
  { label: "Android application backup enabled", pattern: /android:allowBackup="true"/ },
  {
    label: "predictive back bypasses the React Native sheet BackHandler",
    pattern: /android:enableOnBackInvokedCallback="true"/,
  },
];

const run = (binary, args, label, options = {}) => {
  const result = spawnSync(binary, args, {
    cwd: root,
    encoding: options.encoding ?? "utf8",
    maxBuffer: options.maxBuffer ?? 4 * 1024 * 1024,
    shell: process.platform === "win32" && binary.toLowerCase().endsWith(".bat"),
  });
  if (result.error || result.status !== 0) {
    const detail = `${result.stderr ?? ""}${result.stdout ?? ""}`.trim();
    console.error(`${label}${detail ? `\n${detail}` : ""}`);
    process.exit(1);
  }
  return result.stdout;
};

if (!debugValidation && !unbackedValidation) {
  const sourceFailures = releaseSourcePolicyFailures(
    readReleaseSourceState(root),
  );
  if (sourceFailures.length) {
    console.error("Publishable Android source policy failed:");
    for (const failure of sourceFailures) console.error(`- ${failure}`);
    process.exit(1);
  }
}

const bundletoolOutput = (classpath, args, label) =>
  run(
    "java",
    [
      "-cp",
      classpath,
      "com.android.tools.build.bundletool.BundleToolMain",
      ...args,
    ],
    label,
    { maxBuffer: 16 * 1024 * 1024 },
  );

const releaseInputs = [
  "App.tsx",
  "index.ts",
  "app.config.ts",
  "package.json",
  "package-lock.json",
  "src",
  "assets",
  "plugins",
  "android/app/src",
].map((entry) => path.join(root, entry));

const newestMtime = (inputPath) => {
  const stats = statSync(inputPath);
  if (!stats.isDirectory()) return stats.mtimeMs;
  return readdirSync(inputPath, { withFileTypes: true }).reduce(
    (newest, entry) =>
      Math.max(newest, newestMtime(path.join(inputPath, entry.name))),
    stats.mtimeMs,
  );
};

if (!existsSync(bundlePath)) {
  console.error(`Missing release bundle: ${bundlePath}`);
  process.exit(1);
}

const gradle =
  process.platform === "win32" ? "android\\gradlew.bat" : "./android/gradlew";
const classpathOutput = run(
  gradle,
  [
    "-p",
    "android",
    "-q",
    "--console=plain",
    "-I",
    classpathBridge,
    "bespottedBundletoolClasspath",
  ],
  "Could not resolve bundletool from the Android Gradle Plugin.",
);
const bundletoolClasspath = parseBundletoolClasspath(classpathOutput);
if (!bundletoolClasspath) {
  console.error("Android Gradle Plugin did not expose its bundletool classpath.");
  process.exit(1);
}

bundletoolOutput(
  bundletoolClasspath,
  ["validate", `--bundle=${bundlePath}`],
  "Android release bundle failed bundletool validation.",
);
const manifest = bundletoolOutput(
  bundletoolClasspath,
  ["dump", "manifest", `--bundle=${bundlePath}`, "--module=base"],
  "Could not read the base manifest from the Android release bundle.",
);
const bundleConfig = bundletoolOutput(
  bundletoolClasspath,
  ["dump", "config", `--bundle=${bundlePath}`],
  "Could not read BundleConfig from the Android release bundle.",
);
const embeddedConfig = run(
  "unzip",
  ["-p", bundlePath, "base/assets/app.config"],
  "Could not read the embedded Expo config from the Android bundle.",
);
if (!embeddedConfig.trim()) {
  console.error("The embedded Expo config in the Android bundle is empty.");
  process.exit(1);
}

let parsedEmbeddedConfig;
try {
  parsedEmbeddedConfig = JSON.parse(embeddedConfig);
} catch {
  console.error("The embedded Expo config in the Android bundle is invalid JSON.");
  process.exit(1);
}

const embeddedExtra = parsedEmbeddedConfig.extra ?? {};
const clerkKey = embeddedExtra.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
const clerkFrontendApi = parsePublishableKey(clerkKey)?.frontendApi ?? "";
const googleWebClientId = embeddedExtra.EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID;
const posthogProjectKey = embeddedExtra.EXPO_PUBLIC_POSTHOG_API_KEY;
const posthogHost = embeddedExtra.EXPO_PUBLIC_POSTHOG_HOST;
const easProjectId = embeddedExtra.eas?.projectId;
const embeddedUpdates = parsedEmbeddedConfig.updates ?? {};
const runtimePolicy = parsedEmbeddedConfig.runtimeVersion?.policy;
if (
  embeddedExtra.EXPO_PUBLIC_API_URL !== "https://api.be-spotted.org" ||
  embeddedExtra.EXPO_PUBLIC_TILE_BASE_URL !== "https://api.be-spotted.org/tiles" ||
  embeddedExtra.EXPO_PUBLIC_PLACE_SEARCH_URL !== "https://photon.komoot.io/api" ||
  !isSafePublicHttpsUrl(embeddedExtra.EXPO_PUBLIC_API_URL) ||
  !isSafePublicHttpsUrl(embeddedExtra.EXPO_PUBLIC_TILE_BASE_URL) ||
  !isPublishableKey(clerkKey) ||
  !isProductionFromPublishableKey(clerkKey) ||
  clerkFrontendApi.toLowerCase().replace(/\.$/, "") !== "clerk.be-spotted.org" ||
  isReservedOrPrivateHostname(clerkFrontendApi) ||
  !/^\d+-[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(
    googleWebClientId ?? "",
  ) ||
  !/^phc_[A-Za-z0-9]+$/.test(posthogProjectKey ?? "") ||
  posthogHost !== "https://eu.i.posthog.com" ||
  easProjectId !== "8a468943-5ae4-40ef-bbbf-1e94b1bd2594" ||
  embeddedUpdates.url !==
    "https://u.expo.dev/8a468943-5ae4-40ef-bbbf-1e94b1bd2594" ||
  embeddedUpdates.requestHeaders?.["expo-channel-name"] !== "production" ||
  runtimePolicy !== "nativeVersion"
) {
  console.error(
    "Android release bundle contains a missing API/Clerk/PostHog/OTA value.",
  );
  process.exit(1);
}

const expectedPermissions = new Map([
  ["android.permission.ACCESS_COARSE_LOCATION", null],
  ["android.permission.ACCESS_FINE_LOCATION", null],
  ["android.permission.CAMERA", null],
  ["android.permission.INTERNET", null],
  ["android.permission.READ_EXTERNAL_STORAGE", "32"],
  ["android.permission.VIBRATE", null],
  ["android.permission.WRITE_EXTERNAL_STORAGE", "32"],
  ["android.permission.ACCESS_NETWORK_STATE", null],
  ["android.permission.ACCESS_WIFI_STATE", null],
  ["android.permission.USE_BIOMETRIC", null],
  ["android.permission.USE_FINGERPRINT", null],
  ["android.permission.WAKE_LOCK", null],
  ["app.bespotted.mobile.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION", null],
  // Push (expo-notifications + Firebase Cloud Messaging), docs/PUSH_NOTIFICATIONS.md.
  ["android.permission.POST_NOTIFICATIONS", null],
  ["android.permission.RECEIVE_BOOT_COMPLETED", null],
  ["com.google.android.c2dm.permission.RECEIVE", null],
  // App icon badge counters that expo-notifications declares for launchers.
  ["android.permission.READ_APP_BADGE", null],
  ["com.anddoes.launcher.permission.UPDATE_COUNT", null],
  ["com.htc.launcher.permission.READ_SETTINGS", null],
  ["com.htc.launcher.permission.UPDATE_SHORTCUT", null],
  ["com.huawei.android.launcher.permission.CHANGE_BADGE", null],
  ["com.huawei.android.launcher.permission.READ_SETTINGS", null],
  ["com.huawei.android.launcher.permission.WRITE_SETTINGS", null],
  ["com.majeur.launcher.permission.UPDATE_BADGE", null],
  ["com.oppo.launcher.permission.READ_SETTINGS", null],
  ["com.oppo.launcher.permission.WRITE_SETTINGS", null],
  ["com.sec.android.provider.badge.permission.READ", null],
  ["com.sec.android.provider.badge.permission.WRITE", null],
  ["com.sonyericsson.home.permission.BROADCAST_BADGE", null],
  ["com.sonymobile.home.permission.PROVIDER_INSERT_BADGE", null],
  ["me.everything.badger.permission.BADGE_COUNT_READ", null],
  ["me.everything.badger.permission.BADGE_COUNT_WRITE", null],
]);
const actualPermissions = new Map(
  [...manifest.matchAll(/<uses-permission\b([^>]*)\/?\s*>/g)].map(
    ([, attributes]) => {
      const name = attributes.match(/android:name="([^"]+)"/)?.[1] ?? "";
      const maxSdkVersion =
        attributes.match(/android:maxSdkVersion="([^"]+)"/)?.[1] ?? null;
      return [name, maxSdkVersion];
    },
  ),
);
if (
  actualPermissions.size !== expectedPermissions.size ||
  [...expectedPermissions].some(
    ([name, maxSdkVersion]) => actualPermissions.get(name) !== maxSdkVersion,
  )
) {
  console.error("Android release manifest permission set changed; review Data Safety first.");
  console.error(`Expected: ${JSON.stringify([...expectedPermissions])}`);
  console.error(`Actual: ${JSON.stringify([...actualPermissions])}`);
  process.exit(1);
}

for (const featureName of [
  "android.hardware.camera",
  "android.hardware.location",
]) {
  const feature = [...manifest.matchAll(/<uses-feature\b([^>]*)\/?\s*>/g)]
    .map(([, attributes]) => attributes)
    .find((attributes) =>
      attributes.includes(`android:name="${featureName}"`),
    );
  if (!feature?.includes('android:required="false"')) {
    console.error(
      `Android release must keep optional hardware feature ${featureName} available but not required.`,
    );
    process.exit(1);
  }
}

if (/phx_[A-Za-z0-9]+/.test(embeddedConfig)) {
  console.error("Android release bundle contains a PostHog personal API key.");
  process.exit(1);
}

const failures = forbiddenPatterns.filter(({ pattern }) => pattern.test(manifest));

if (failures.length > 0) {
  console.error("Android release manifest contains forbidden development/debug entries:");
  for (const failure of failures) {
    console.error(`- ${failure.label}`);
  }
  process.exit(1);
}

if (!/android:allowBackup="false"/.test(manifest)) {
  console.error("Android release manifest must explicitly disable application backup.");
  process.exit(1);
}

const targetSdkVersion = manifest.match(
  /<uses-sdk\b[^>]*android:targetSdkVersion="(\d+)"/,
)?.[1];
if (targetSdkVersion !== "36") {
  console.error(
    `Android release must target API 36; found ${targetSdkVersion ?? "no targetSdkVersion"}.`,
  );
  process.exit(1);
}

if (!has16KiBBundlePageAlignment(bundleConfig)) {
  console.error(
    "Android release bundle does not request PAGE_ALIGNMENT_16K for generated APKs.",
  );
  process.exit(1);
}

const archiveListing = run(
  "unzip",
  ["-Z1", bundlePath],
  "Could not list Android release bundle contents.",
  { maxBuffer: 16 * 1024 * 1024 },
);
const forbiddenArchiveEntries = forbiddenAndroidArchiveEntries(archiveListing);
if (forbiddenArchiveEntries.length) {
  console.error("Android release bundle contains a forbidden credential/config file.");
  process.exit(1);
}
const nativeLibraries = native64BitLibraryEntries(archiveListing);
if (!nativeLibraries.length) {
  console.error("Android release bundle contains no 64-bit native libraries to verify.");
  process.exit(1);
}

const nativeTempDir = mkdtempSync(path.join(tmpdir(), "bespotted-aab-native-"));
const nativeAlignmentFailures = [];
try {
  run(
    "unzip",
    ["-qq", bundlePath, ...nativeLibraries, "-d", nativeTempDir],
    "Could not extract 64-bit native libraries from the Android release bundle.",
  );
  for (const entry of nativeLibraries) {
    try {
      const result = inspectElf64PageAlignment(
        readFileSync(path.join(nativeTempDir, entry)),
      );
      if (!result.aligned) nativeAlignmentFailures.push(entry);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      nativeAlignmentFailures.push(`${entry} (${message})`);
    }
  }
} finally {
  rmSync(nativeTempDir, { force: true, recursive: true });
}
if (nativeAlignmentFailures.length) {
  console.error("Android release bundle has native libraries without 16 KiB alignment:");
  for (const failure of nativeAlignmentFailures) console.error(`- ${failure}`);
  process.exit(1);
}

const bundleStats = statSync(bundlePath);
const newestInputMtime = Math.max(
  ...releaseInputs.filter(existsSync).map(newestMtime),
);
if (bundleStats.mtimeMs + 1000 < newestInputMtime) {
  console.error(
    "Android release bundle is older than application sources. Rebuild the AAB before verification.",
  );
  process.exit(1);
}

const sizeMb = bundleStats.size / 1024 / 1024;
if (sizeMb < 10) {
  console.error(`Android release bundle is unexpectedly small (${sizeMb.toFixed(1)} MB).`);
  process.exit(1);
}

const certificateDetails = run(
  "keytool",
  ["-printcert", "-jarfile", bundlePath],
  "Could not verify the Android release signing certificate.",
);
if (
  !debugValidation &&
  !unbackedValidation &&
  process.env.BESPOTTED_ANDROID_KEY_RECOVERY_CONFIRMED !== "1"
) {
  console.error(
    "Publishable Android verification requires BESPOTTED_ANDROID_KEY_RECOVERY_CONFIRMED=1.",
  );
  process.exit(1);
}
const certificatePolicy = certificatePolicyFailures({
  certificateDetails,
  expectedFingerprint: process.env.BESPOTTED_ANDROID_EXPECTED_CERT_SHA256,
  validationOnly: debugValidation,
});
if (certificatePolicy.failures.length) {
  console.error("Android release signing certificate failed verification:");
  for (const failure of certificatePolicy.failures) console.error(`- ${failure}`);
  process.exit(1);
}

const signingLabel = debugValidation
  ? certificatePolicy.debugSigned
    ? "debug-signed validation artifact"
    : "explicit validation artifact"
  : unbackedValidation
    ? "certificate-pinned validation artifact (unbacked key)"
  : "certificate-pinned release artifact";
console.log(
  `Android release bundle passed (${sizeMb.toFixed(1)} MB, ${nativeLibraries.length} aligned 64-bit libraries, ${signingLabel}).`,
);
