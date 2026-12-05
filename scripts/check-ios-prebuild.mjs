import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import plistModule from '@expo/plist';

const plist = plistModule.default;

const root = process.cwd();
const auditPrefix = path.join(tmpdir(), 'bespotted-ios-prebuild-');
const auditRoot = mkdtempSync(auditPrefix);
const expo = path.join(auditRoot, 'node_modules', '.bin', 'expo');
const autolinking = path.join(
  auditRoot,
  'node_modules',
  '.bin',
  'expo-modules-autolinking',
);

const releaseEnv = {
  ...process.env,
  BESPOTTED_IGNORE_LOCAL_ENV: '1',
  BESPOTTED_PRODUCTION_RELEASE: '1',
  BESPOTTED_QA_RELEASE: '0',
  NODE_ENV: 'production',
  EXPO_PUBLIC_API_URL: 'https://api.be-spotted.org',
  EXPO_PUBLIC_TILE_BASE_URL: 'https://api.be-spotted.org/tiles',
  EXPO_PUBLIC_PLACE_SEARCH_URL: 'https://photon.komoot.io/api',
  EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY:
    'pk_live_Y2xlcmsuYmUtc3BvdHRlZC5vcmck',
  EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID:
    '123456789-bespotted.apps.googleusercontent.com',
  EXPO_PUBLIC_POSTHOG_API_KEY: 'phc_BespottedReleaseCheck',
  EXPO_PUBLIC_POSTHOG_HOST: 'https://eu.i.posthog.com',
};

const copyIntoAudit = (relativePath) =>
  cpSync(path.join(root, relativePath), path.join(auditRoot, relativePath), {
    recursive: true,
  });

try {
  for (const file of [
    'app.config.ts',
    'package.json',
    'package-lock.json',
    'App.tsx',
    'index.ts',
    'tsconfig.json',
  ]) {
    copyIntoAudit(file);
  }
  copyIntoAudit('assets');
  copyIntoAudit('plugins');
  symlinkSync(path.join(root, 'node_modules'), path.join(auditRoot, 'node_modules'));

  const prebuild = spawnSync(
    expo,
    ['prebuild', '--platform', 'ios', '--no-install', '--clean'],
    { cwd: auditRoot, env: releaseEnv, encoding: 'utf8' },
  );
  if (prebuild.status !== 0) {
    throw new Error(prebuild.stderr || prebuild.stdout || 'iOS prebuild failed');
  }

  const iosRoot = path.join(auditRoot, 'ios');
  const info = plist.parse(
    readFileSync(path.join(iosRoot, 'Bespotted', 'Info.plist'), 'utf8'),
  );
  const entitlements = plist.parse(
    readFileSync(
      path.join(iosRoot, 'Bespotted', 'Bespotted.entitlements'),
      'utf8',
    ),
  );
  const project = readFileSync(
    path.join(iosRoot, 'Bespotted.xcodeproj', 'project.pbxproj'),
    'utf8',
  );

  assert.equal(info.ITSAppUsesNonExemptEncryption, false);
  assert.equal(info.NSAppTransportSecurity?.NSAllowsArbitraryLoads, false);
  assert.equal(info.NSAppTransportSecurity?.NSAllowsLocalNetworking, false);
  assert.equal(
    info.NSLocationWhenInUseUsageDescription,
    'Bespotted używa lokalizacji, aby pokazać miejsca w Twojej okolicy.',
  );
  assert.equal(
    info.NSCameraUsageDescription,
    'Bespotted potrzebuje aparatu, aby zrobić zdjęcie miejsca.',
  );
  assert.equal(
    info.NSPhotoLibraryUsageDescription,
    'Bespotted potrzebuje dostępu do zdjęć i filmów, aby dodać je do wpisu lub profilu.',
  );
  for (const forbiddenKey of [
    'NSBonjourServices',
    'NSLocalNetworkUsageDescription',
    'NSLocationAlwaysAndWhenInUseUsageDescription',
    'NSLocationAlwaysUsageDescription',
    'NSMotionUsageDescription',
    'NSFaceIDUsageDescription',
    'NSMicrophoneUsageDescription',
    'NSUserTrackingUsageDescription',
  ]) {
    assert.equal(info[forbiddenKey], undefined, `${forbiddenKey} is not used`);
  }
  assert.deepEqual(entitlements['com.apple.developer.applesignin'], ['Default']);
  assert.match(project, /TARGETED_DEVICE_FAMILY = "1";/);
  assert.match(project, /IPHONEOS_DEPLOYMENT_TARGET = 17\.0;/);
  assert.match(project, /PRODUCT_BUNDLE_IDENTIFIER = "app\.bespotted\.mobile";/);

  const linked = spawnSync(
    autolinking,
    ['resolve', '--platform', 'apple', '--json'],
    { cwd: auditRoot, encoding: 'utf8' },
  );
  if (linked.status !== 0) {
    throw new Error(linked.stderr || linked.stdout || 'iOS autolinking failed');
  }
  const linkedPackages = JSON.parse(linked.stdout).modules.map(
    (module) => module.packageName,
  );
  for (const forbiddenPackage of [
    '@expo/log-box',
    '@solana-mobile/mobile-wallet-adapter-protocol',
    'expo-dev-client',
    'expo-dev-launcher',
    'expo-dev-menu',
    'expo-dev-menu-interface',
  ]) {
    assert.ok(
      !linkedPackages.includes(forbiddenPackage),
      `${forbiddenPackage} must not be linked into iOS production`,
    );
  }

  console.log('Production iOS prebuild permissions and autolinking passed.');
} finally {
  if (!auditRoot.startsWith(auditPrefix)) {
    throw new Error('Refusing to clean an unexpected audit directory.');
  }
  rmSync(auditRoot, { recursive: true, force: true });
}
