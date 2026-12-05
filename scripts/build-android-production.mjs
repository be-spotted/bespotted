import { existsSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import {
  readReleaseSourceState,
  releaseSourcePolicyFailures,
} from './android-release-utils.mjs';

const root = process.cwd();
const env = {
  ...process.env,
  BESPOTTED_IGNORE_LOCAL_ENV: "1",
  BESPOTTED_PERFORMANCE_BUILD:
    process.env.BESPOTTED_PERFORMANCE_BUILD ?? "0",
  BESPOTTED_PRODUCTION_RELEASE:
    process.env.BESPOTTED_PRODUCTION_RELEASE ?? "1",
  BESPOTTED_QA_RELEASE: process.env.BESPOTTED_QA_RELEASE ?? "0",
  NODE_ENV: process.env.NODE_ENV || "production",
};
delete env.EXPO_PUBLIC_ANDROID_API_HOST;
delete env.EXPO_PUBLIC_ANDROID_API_PORT;
const releaseModes = [
  ["production", env.BESPOTTED_PRODUCTION_RELEASE],
  ["qa", env.BESPOTTED_QA_RELEASE],
  ["performance", env.BESPOTTED_PERFORMANCE_BUILD],
].filter(([, value]) => value === "1" || value === "true");
if (releaseModes.length !== 1) {
  console.error("Publishable Android build requires exactly one release mode.");
  process.exit(1);
}

const allowDebugSigning = env.BESPOTTED_ALLOW_DEBUG_SIGNING === '1';
const recoveryConfirmed =
  env.BESPOTTED_ANDROID_KEY_RECOVERY_CONFIRMED === '1';
const allowUnbackedSigning = env.BESPOTTED_ALLOW_UNBACKED_SIGNING === '1';
const signingVariables = [
  'BESPOTTED_ANDROID_KEYSTORE_PATH',
  'BESPOTTED_ANDROID_KEYSTORE_PASSWORD',
  'BESPOTTED_ANDROID_KEY_ALIAS',
  'BESPOTTED_ANDROID_KEY_PASSWORD',
  'BESPOTTED_ANDROID_EXPECTED_CERT_SHA256',
];

if (!allowDebugSigning && !allowUnbackedSigning) {
  const sourceFailures = releaseSourcePolicyFailures(
    readReleaseSourceState(root),
  );
  if (sourceFailures.length) {
    console.error('Publishable Android source policy failed:');
    for (const failure of sourceFailures) console.error(`- ${failure}`);
    process.exit(1);
  }
}

if (!allowDebugSigning) {
  const missing = signingVariables.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    console.error(`Missing Android release signing variables: ${missing.join(', ')}`);
    console.error(
      'For a non-publishable local validation only, set BESPOTTED_ALLOW_DEBUG_SIGNING=1.',
    );
    process.exit(1);
  }

  env.BESPOTTED_ANDROID_KEYSTORE_PATH = path.resolve(
    root,
    env.BESPOTTED_ANDROID_KEYSTORE_PATH,
  );
  if (!existsSync(env.BESPOTTED_ANDROID_KEYSTORE_PATH)) {
    console.error('Android release keystore does not exist at the configured path.');
    process.exit(1);
  }
  if (!recoveryConfirmed && !allowUnbackedSigning) {
    console.error(
      'Publishable signing requires BESPOTTED_ANDROID_KEY_RECOVERY_CONFIRMED=1 after an independent encrypted recovery copy has been verified.',
    );
    console.error(
      'For a non-publishable signing validation only, set BESPOTTED_ALLOW_UNBACKED_SIGNING=1.',
    );
    process.exit(1);
  }
  if (allowUnbackedSigning && !recoveryConfirmed) {
    console.warn(
      'Building with an upload key that has no confirmed independent recovery copy. This artifact is validation-only and must not be uploaded.',
    );
  }
}

const run = (command, args) => {
  const result = spawnSync(command, args, {
    cwd: root,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};

// A performance or debug prebuild may have generated another package/scheme.
// Production must never reuse that native tree.
run('npx', [
  'expo',
  'prebuild',
  '--clean',
  '--platform',
  'android',
  '--no-install',
]);

const bundlePath = path.join(
  root,
  'android/app/build/outputs/bundle/release/app-release.aab',
);
rmSync(bundlePath, { force: true });

const gradle =
  process.platform === 'win32' ? 'android\\gradlew.bat' : './android/gradlew';
run(gradle, [
  '-p',
  'android',
  'bundleRelease',
  '-Pbespotted.productionRelease=true',
]);
run('node', ['scripts/check-android-release-manifest.mjs']);
