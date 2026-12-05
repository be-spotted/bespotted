import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const expo = path.join(
  root,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'expo.cmd' : 'expo',
);
const baseEnv = {
  ...process.env,
  BESPOTTED_PRODUCTION_RELEASE: '1',
  NODE_ENV: 'production',
  EXPO_PUBLIC_API_URL: 'https://api.be-spotted.org',
  EXPO_PUBLIC_TILE_BASE_URL: 'https://api.be-spotted.org/tiles',
  EXPO_PUBLIC_PLACE_SEARCH_URL: 'https://photon.komoot.io/api',
  EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID:
    '123456789-bespotted.apps.googleusercontent.com',
  EXPO_PUBLIC_POSTHOG_API_KEY: 'phc_releasevalidation',
  EXPO_PUBLIC_POSTHOG_HOST: 'https://eu.i.posthog.com',
};

const readConfig = (publishableKey, overrides = {}) =>
  spawnSync(expo, ['config', '--type', 'public'], {
    cwd: root,
    env: {
      ...baseEnv,
      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: publishableKey,
      ...overrides,
    },
    encoding: 'utf8',
  });

const invalid = readConfig('pk_live_release_validation');
if (invalid.status === 0) {
  console.error('Production config accepted an invalid Clerk publishable key.');
  process.exit(1);
}

const encodedFrontendApi = Buffer.from('clerk.be-spotted.org$')
  .toString('base64')
  .replace(/=+$/, '');
const validShape = readConfig(`pk_live_${encodedFrontendApi}`);
if (validShape.status !== 0) {
  console.error(validShape.stderr || validShape.stdout);
  process.exit(validShape.status ?? 1);
}

const prebuildConfigResult = spawnSync(
  expo,
  ['config', '--type', 'prebuild', '--json'],
  {
    cwd: root,
    env: {
      ...baseEnv,
      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: `pk_live_${encodedFrontendApi}`,
    },
    encoding: 'utf8',
  },
);
if (prebuildConfigResult.status !== 0) {
  console.error(prebuildConfigResult.stderr || prebuildConfigResult.stdout);
  process.exit(prebuildConfigResult.status ?? 1);
}

let prebuildConfig;
try {
  prebuildConfig = JSON.parse(prebuildConfigResult.stdout);
} catch {
  console.error('Expo prebuild config did not return valid JSON.');
  process.exit(1);
}

const { updates } = prebuildConfig;
if (
  updates?.codeSigningCertificate !== './certs/certificate.pem' ||
  updates?.codeSigningMetadata?.alg !== 'rsa-v1_5-sha256'
) {
  console.error('Production config must sign OTA updates.');
  process.exit(1);
}

const ios = prebuildConfig.ios ?? {};
const pluginNames = (prebuildConfig.plugins ?? []).map((plugin) =>
  Array.isArray(plugin) ? plugin[0] : plugin,
);
const buildProperties = (prebuildConfig.plugins ?? []).find(
  (plugin) => Array.isArray(plugin) && plugin[0] === 'expo-build-properties',
);
const validIosConfig =
  prebuildConfig.platforms?.includes('ios') &&
  ios.bundleIdentifier === 'app.bespotted.mobile' &&
  ios.buildNumber === '1' &&
  ios.supportsTablet === false &&
  ios.usesAppleSignIn === true &&
  ios.config?.usesNonExemptEncryption === false &&
  ios.icon === './assets/icon-ios.png' &&
  buildProperties?.[1]?.ios?.deploymentTarget === '17.0' &&
  pluginNames.includes('expo-apple-authentication');
if (!validIosConfig) {
  console.error('Production config is missing the reviewed iOS/App Store settings.');
  process.exit(1);
}

const iosIcon = readFileSync(path.join(root, 'assets', 'icon-ios.png'));
const pngSignature = '89504e470d0a1a0a';
const validPngHeader =
  iosIcon.length >= 33 &&
  iosIcon.subarray(0, 8).toString('hex') === pngSignature &&
  iosIcon.subarray(12, 16).toString('ascii') === 'IHDR';
const iconWidth = validPngHeader ? iosIcon.readUInt32BE(16) : 0;
const iconHeight = validPngHeader ? iosIcon.readUInt32BE(20) : 0;
const iconColorType = validPngHeader ? iosIcon[25] : -1;
const hasPngChunk = (buffer, expectedType) => {
  for (let offset = 8; offset + 12 <= buffer.length;) {
    const dataLength = buffer.readUInt32BE(offset);
    const nextOffset = offset + dataLength + 12;
    if (nextOffset > buffer.length) return false;
    if (buffer.subarray(offset + 4, offset + 8).toString('ascii') === expectedType) {
      return true;
    }
    offset = nextOffset;
  }
  return false;
};
const hasTransparencyChunk = validPngHeader && hasPngChunk(iosIcon, 'tRNS');
if (
  !validPngHeader ||
  iconWidth !== 1024 ||
  iconHeight !== 1024 ||
  iconColorType === 4 ||
  iconColorType === 6 ||
  hasTransparencyChunk
) {
  console.error('The iOS icon must be a 1024x1024 PNG without an alpha channel.');
  process.exit(1);
}

const easConfig = JSON.parse(readFileSync(path.join(root, 'eas.json'), 'utf8'));
const iosProductionProfile = easConfig.build?.['ios-production'];
if (
  easConfig.cli?.version !== '21.0.1' ||
  easConfig.cli?.requireCommit !== true ||
  iosProductionProfile?.distribution !== 'store' ||
  iosProductionProfile?.channel !== 'production' ||
  iosProductionProfile?.environment !== 'production' ||
  iosProductionProfile?.env?.BESPOTTED_PRODUCTION_RELEASE !== '1' ||
  iosProductionProfile?.env?.BESPOTTED_QA_RELEASE !== '0'
) {
  console.error('EAS iOS production profile is not pinned to reviewed release settings.');
  process.exit(1);
}
for (const requiredUpdateValue of [
  "8a468943-5ae4-40ef-bbbf-1e94b1bd2594",
  "https://u.expo.dev/8a468943-5ae4-40ef-bbbf-1e94b1bd2594",
  "expo-channel-name",
  "production",
  "nativeVersion",
]) {
  if (!validShape.stdout.includes(requiredUpdateValue)) {
    console.error(`Production config is missing OTA value: ${requiredUpdateValue}`);
    process.exit(1);
  }
}

const wrongFrontendApi = Buffer.from('clerk.other-product.org$')
  .toString('base64')
  .replace(/=+$/, '');
const wrongProductionInstance = readConfig(`pk_live_${wrongFrontendApi}`);
if (wrongProductionInstance.status === 0) {
  console.error('Production config accepted a Clerk key for another domain.');
  process.exit(1);
}

const wrongProductionApi = readConfig(`pk_live_${encodedFrontendApi}`, {
  EXPO_PUBLIC_API_URL: 'https://api.other-product.org',
  EXPO_PUBLIC_TILE_BASE_URL: 'https://api.other-product.org/tiles',
});
if (wrongProductionApi.status === 0) {
  console.error('Production config accepted endpoints outside be-spotted.org.');
  process.exit(1);
}

const wrongPlaceSearch = readConfig(`pk_live_${encodedFrontendApi}`, {
  EXPO_PUBLIC_PLACE_SEARCH_URL: 'https://search.other-product.org/api',
});
if (wrongPlaceSearch.status === 0) {
  console.error('Production config accepted an unreviewed place-search endpoint.');
  process.exit(1);
}

const placeholderUrl = readConfig(`pk_live_${encodedFrontendApi}`, {
  EXPO_PUBLIC_API_URL: 'https://api.example.invalid',
});
if (placeholderUrl.status === 0) {
  console.error('Production config accepted a reserved placeholder API URL.');
  process.exit(1);
}

const missingUrl = readConfig(`pk_live_${encodedFrontendApi}`, {
  EXPO_PUBLIC_TILE_BASE_URL: '',
});
if (missingUrl.status === 0) {
  console.error('Production config accepted a missing tile URL.');
  process.exit(1);
}

const missingGoogleClient = readConfig(`pk_live_${encodedFrontendApi}`, {
  EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID: '',
  // The developer shell may legitimately source this value from a local
  // ignored .env file. Disable that fallback so this case proves the release
  // guard itself rejects a genuinely missing value.
  BESPOTTED_IGNORE_LOCAL_ENV: '1',
});
if (missingGoogleClient.status === 0) {
  console.error('Production config accepted a missing Google web client ID.');
  process.exit(1);
}

for (const invalidPosthog of [
  { EXPO_PUBLIC_POSTHOG_API_KEY: 'phx_personal_key' },
  { EXPO_PUBLIC_POSTHOG_HOST: 'https://us.i.posthog.com' },
]) {
  if (readConfig(`pk_live_${encodedFrontendApi}`, invalidPosthog).status === 0) {
    console.error('Production config accepted invalid PostHog inputs.');
    process.exit(1);
  }
}

const encodedQaFrontendApi = Buffer.from('clerk.qa.bespotted.app$')
  .toString('base64')
  .replace(/=+$/, '');
const qaApiUrl = 'https://qa-api.bespotted.app';
const validQa = readConfig(`pk_test_${encodedQaFrontendApi}`, {
  BESPOTTED_PRODUCTION_RELEASE: '',
  BESPOTTED_QA_RELEASE: '1',
  EXPO_PUBLIC_API_URL: qaApiUrl,
  EXPO_PUBLIC_TILE_BASE_URL: `${qaApiUrl}/tiles`,
  EXPO_PUBLIC_PLACE_SEARCH_URL: 'https://photon.komoot.io/api',
});
if (validQa.status !== 0 || !validQa.stdout.includes(qaApiUrl)) {
  console.error(validQa.stderr || validQa.stdout || 'QA process env was not embedded.');
  process.exit(validQa.status ?? 1);
}
if (!validQa.stdout.includes("staging")) {
  console.error("Standalone QA config is not pinned to the staging OTA channel.");
  process.exit(1);
}

const invalidQa = readConfig('pk_test_invalid', {
  BESPOTTED_PRODUCTION_RELEASE: '',
  BESPOTTED_QA_RELEASE: '1',
});
if (invalidQa.status === 0) {
  console.error('QA config accepted an invalid Clerk publishable key.');
  process.exit(1);
}

console.log('Production Android/iOS and standalone QA release config guards passed.');
