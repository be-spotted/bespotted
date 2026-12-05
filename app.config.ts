import type { ExpoConfig } from "@expo/config-types";
import {
  isProductionFromPublishableKey,
  isPublishableKey,
  parsePublishableKey,
} from "@clerk/shared/keys";
import { config as loadEnv } from "dotenv";
import { existsSync } from "node:fs";
import { isIP } from "node:net";

const PRODUCTION_API_URL = "https://api.be-spotted.org";
const PRODUCTION_TILE_BASE_URL = `${PRODUCTION_API_URL}/tiles`;
const PRODUCTION_PLACE_SEARCH_URL = "https://photon.komoot.io/api";
const PRODUCTION_CLERK_FRONTEND_API = "clerk.be-spotted.org";
const PRODUCTION_POSTHOG_HOST = "https://eu.i.posthog.com";
const EAS_PROJECT_ID = "8a468943-5ae4-40ef-bbbf-1e94b1bd2594";
const SHARE_LINK_HOST = "app.be-spotted.org";
const SHARE_LINK_PATH_PREFIX = "/spots/";

const reservedDomain = (hostname: string) => {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const reservedNames = ["localhost", "example.com", "example.net", "example.org"];
  const reservedSuffixes = [".localhost", ".invalid", ".test", ".example"];
  return (
    reservedNames.some((name) => host === name || host.endsWith(`.${name}`)) ||
    reservedSuffixes.some((suffix) => host.endsWith(suffix))
  );
};

const privateIp = (hostname: string) => {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) === 6) {
    const normalized = host.toLowerCase();
    return (
      normalized === "::" ||
      normalized === "::1" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("fe8") ||
      normalized.startsWith("fe9") ||
      normalized.startsWith("fea") ||
      normalized.startsWith("feb")
    );
  }
  if (isIP(host) !== 4) return false;
  const [a, b] = host.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19))
  );
};

const requireProductionPublicUrl = (label: string, value: string) => {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`Production mobile release requires a valid ${label}.`);
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    reservedDomain(parsed.hostname) ||
    privateIp(parsed.hostname)
  ) {
    throw new Error(
      `Production mobile release requires a public HTTPS ${label} without credentials.`,
    );
  }
};

const productionRelease =
  process.env.BESPOTTED_PRODUCTION_RELEASE === "1" ||
  process.env.BESPOTTED_PRODUCTION_RELEASE === "true";
const qaRelease =
  process.env.BESPOTTED_QA_RELEASE === "1" ||
  process.env.BESPOTTED_QA_RELEASE === "true";
const performanceBuild =
  process.env.BESPOTTED_PERFORMANCE_BUILD === "1" ||
  process.env.BESPOTTED_PERFORMANCE_BUILD === "true";
const standaloneRelease = productionRelease || qaRelease || performanceBuild;
const appId = performanceBuild ? "app.bespotted.mobile.performance" : "app.bespotted.mobile";
const updateChannel = productionRelease
  ? "production"
  : qaRelease || performanceBuild
    ? "staging"
    : "development";

// Explicit non-empty process env wins. Nix shells intentionally declare some
// Expo variables as empty, so fill those from `.env` instead of letting an
// empty inherited value shadow the local build configuration. `.env.example`
// remains documentation/schema and never affects a build.
const loadedEnv =
  process.env.BESPOTTED_IGNORE_LOCAL_ENV === "1"
    ? {}
    : (loadEnv({ path: ".env", quiet: true }).parsed ?? {});

for (const [key, value] of Object.entries(loadedEnv)) {
  if (!process.env[key]?.trim()) process.env[key] = value;
}

const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? "";
const tileBaseUrl = process.env.EXPO_PUBLIC_TILE_BASE_URL ?? "";
const placeSearchUrl = process.env.EXPO_PUBLIC_PLACE_SEARCH_URL ?? "";

if (standaloneRelease && !performanceBuild) {
  requireProductionPublicUrl("EXPO_PUBLIC_API_URL", apiUrl);
  requireProductionPublicUrl("EXPO_PUBLIC_TILE_BASE_URL", tileBaseUrl);
  requireProductionPublicUrl("EXPO_PUBLIC_PLACE_SEARCH_URL", placeSearchUrl);

  if (
    productionRelease &&
    (apiUrl !== PRODUCTION_API_URL ||
      tileBaseUrl !== PRODUCTION_TILE_BASE_URL ||
      placeSearchUrl !== PRODUCTION_PLACE_SEARCH_URL)
  ) {
    throw new Error(
      `Production mobile release requires ${PRODUCTION_API_URL}, ${PRODUCTION_TILE_BASE_URL}, and ${PRODUCTION_PLACE_SEARCH_URL}.`,
    );
  }

  const clerkKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
  const googleWebClientId = process.env.EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID ?? "";
  const clerkFrontendApi = parsePublishableKey(clerkKey)?.frontendApi ?? "";
  const invalidClerkKey =
    !isPublishableKey(clerkKey) ||
    !clerkFrontendApi ||
    reservedDomain(clerkFrontendApi) ||
    privateIp(clerkFrontendApi) ||
    (productionRelease &&
      (!isProductionFromPublishableKey(clerkKey) ||
        clerkFrontendApi.toLowerCase().replace(/\.$/, "") !==
          PRODUCTION_CLERK_FRONTEND_API));
  if (invalidClerkKey) {
    throw new Error(
      productionRelease
        ? `Production mobile release requires the Clerk live key for ${PRODUCTION_CLERK_FRONTEND_API}.`
        : "QA mobile release requires a valid non-placeholder Clerk publishable key.",
    );
  }
  if (
    !/^\d+-[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(googleWebClientId)
  ) {
    throw new Error(
      "Standalone mobile release requires EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID.",
    );
  }
  if (
    productionRelease &&
    (!/^phc_[A-Za-z0-9]+$/.test(
      process.env.EXPO_PUBLIC_POSTHOG_API_KEY ?? "",
    ) ||
      process.env.EXPO_PUBLIC_POSTHOG_HOST !== PRODUCTION_POSTHOG_HOST)
  ) {
    throw new Error(
      `Production mobile release requires a public PostHog project key and ${PRODUCTION_POSTHOG_HOST}.`,
    );
  }
}

const needsCleartextTraffic =
  [apiUrl, tileBaseUrl].some((url) => url.startsWith("http://")) &&
  (!standaloneRelease || performanceBuild);

// FCM needs the Firebase config for app.bespotted.mobile. EAS provides it as a
// file environment variable; builds without it keep working, only push is off.
// The performance package is a different app id, so it never uses this file.
const googleServicesFile = (() => {
  const path = process.env.GOOGLE_SERVICES_JSON?.trim();
  return path && !performanceBuild && existsSync(path) ? path : undefined;
})();

const config: ExpoConfig = {
  name: performanceBuild ? "Bespotted Load Test" : "Bespotted",
  slug: "bespotted",
  owner: "bespotted",
  version: process.env.BESPOTTED_APP_VERSION?.trim() || "1.0.1",
  platforms: ["android", "ios"],
  runtimeVersion: { policy: "nativeVersion" },
  updates: {
    url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
    requestHeaders: {
      "expo-channel-name": updateChannel,
    },
    checkAutomatically: "ON_LOAD",
    fallbackToCacheTimeout: 0,
    // Signed end to end, so a stolen Expo account cannot ship code to phones. The
    // private key is never in this repo, see docs/OTA_AND_FEATURE_FLAGS.md.
    codeSigningCertificate: "./certs/certificate.pem",
    codeSigningMetadata: { keyid: "main", alg: "rsa-v1_5-sha256" },
  },
  orientation: "default",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  // The second scheme is the app id: only this build claims it, so the
  // sign-in return never goes to another Bespotted copy on the same phone.
  scheme: [performanceBuild ? "bespotted-load-test" : "bespotted", appId],
  ios: {
    bundleIdentifier: appId,
    buildNumber: "1",
    supportsTablet: false,
    usesAppleSignIn: true,
    icon: "./assets/icon-ios.png",
    config: {
      // Bespotted uses system TLS and standard SDK cryptography only. Revisit
      // this declaration before release if custom or non-exempt crypto is added.
      usesNonExemptEncryption: false,
    },
  },
  android: {
    package: appId,
    ...(googleServicesFile ? { googleServicesFile } : {}),
    versionCode: process.env.BESPOTTED_APP_VERSION_CODE?.trim()
      ? parseInt(process.env.BESPOTTED_APP_VERSION_CODE.trim(), 10)
      : 2,
    adaptiveIcon: {
      backgroundColor: "#4A18AE",
      foregroundImage: "./assets/android-icon-foreground.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    permissions: ["ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "CAMERA"],
    blockedPermissions: [
      "android.permission.RECORD_AUDIO",
      "android.permission.SYSTEM_ALERT_WINDOW",
    ],
    // Profile/feed caches live in AsyncStorage. They must not be copied into a
    // new Android installation or a device backup. SecureStore has separate
    // exclusion rules, but those do not cover ordinary AsyncStorage.
    allowBackup: false,
    // Shared posts are https links. Only /spots/ is claimed so login and other
    // web routes stay in the browser. The load-test package must not claim the
    // host, two apps would compete for the same links. Verification also needs
    // https://app.be-spotted.org/.well-known/assetlinks.json (webapp/public).
    ...(performanceBuild
      ? {}
      : {
          intentFilters: [
            {
              autoVerify: true,
              action: "VIEW",
              data: [
                {
                  scheme: "https",
                  host: SHARE_LINK_HOST,
                  pathPrefix: SHARE_LINK_PATH_PREFIX,
                },
              ],
              category: ["BROWSABLE", "DEFAULT"],
            },
          ],
        }),
    // React Native BackHandler owns the in-app sheet stack. Predictive back
    // bypassed it on the physical Android QA device with SDK 56/RN 0.85.
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    "@clerk/expo",
    "expo-apple-authentication",
    // MapLibre Android 13.2.0, the default of maplibre-react-native 11.3.6,
    // crashes when a layer is removed after its style was replaced
    // (maplibre-native #4300, maplibre-react-native #1647). 13.6.1 is what
    // maplibre-react-native 11.5.2 ships.
    ["@maplibre/maplibre-react-native", { android: { nativeVersion: "13.6.1" } }],
    [
      "expo-build-properties",
      {
        android: {
          usesCleartextTraffic: needsCleartextTraffic,
        },
        ios: {
          deploymentTarget: "17.0",
        },
      },
    ],
    "expo-font",
    "expo-image",
    [
      "expo-secure-store",
      {
        configureAndroidBackup: true,
        faceIDPermission: false,
      },
    ],
    [
      "expo-image-picker",
      {
        photosPermission:
          "Bespotted potrzebuje dostępu do zdjęć i filmów, aby dodać je do wpisu lub profilu.",
        cameraPermission:
          "Bespotted potrzebuje aparatu, aby zrobić zdjęcie miejsca.",
        microphonePermission: false,
      },
    ],
    [
      "expo-location",
      {
        locationWhenInUsePermission:
          "Bespotted używa lokalizacji, aby pokazać miejsca w Twojej okolicy.",
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        motionUsagePermission: false,
      },
    ],
    [
      "expo-video",
      {
        supportsBackgroundPlayback: false,
        supportsPictureInPicture: false,
      },
    ],
    "expo-web-browser",
    "expo-localization",
    [
      "expo-notifications",
      {
        icon: "./assets/notification-icon.png",
        color: "#4A18AE",
        defaultChannel: "followed-posts",
      },
    ],
    [
      "expo-splash-screen",
      {
        image: "./assets/splash-icon.png",
        imageWidth: 180,
        resizeMode: "contain",
        backgroundColor: "#E8E9FA",
        dark: {
          image: "./assets/splash-icon-dark.png",
          backgroundColor: "#2F3654",
        },
      },
    ],
    "./plugins/withProductionAndroidManifest",
    "./plugins/withAndroidActivity",
    "./plugins/withKeyboardControllerInsets",
    "./plugins/withMapLibreGestures",
    "./plugins/withProductionIosInfoPlist",
  ],
  extra: {
    pushAndroidConfigured: Boolean(googleServicesFile),
    eas: {
      projectId: EAS_PROJECT_ID,
    },
    EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY:
      process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY,
    EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID:
      process.env.EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID,
    EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
    EXPO_PUBLIC_ANDROID_API_HOST: process.env.EXPO_PUBLIC_ANDROID_API_HOST,
    EXPO_PUBLIC_ANDROID_API_PORT: process.env.EXPO_PUBLIC_ANDROID_API_PORT,
    EXPO_PUBLIC_PLACE_SEARCH_URL:
      process.env.EXPO_PUBLIC_PLACE_SEARCH_URL,
    EXPO_PUBLIC_TILE_BASE_URL: process.env.EXPO_PUBLIC_TILE_BASE_URL,
    EXPO_PUBLIC_POSTHOG_API_KEY: process.env.EXPO_PUBLIC_POSTHOG_API_KEY,
    EXPO_PUBLIC_POSTHOG_HOST: process.env.EXPO_PUBLIC_POSTHOG_HOST,
  },
};

export default config;
