import { makeRedirectUri } from "expo-auth-session";
import Constants from "expo-constants";
import * as Linking from "expo-linking";
import { Platform } from "react-native";

import type { MapProviderId } from "../app/types";
import { spotIdFromDeepLinkParts, spotWebLinkFor } from "./deepLinks";

export const CLERK_KEY =
  process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ??
  Constants.expoConfig?.extra?.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;

export const POSTHOG_API_KEY =
  process.env.EXPO_PUBLIC_POSTHOG_API_KEY ??
  Constants.expoConfig?.extra?.EXPO_PUBLIC_POSTHOG_API_KEY;
export const POSTHOG_HOST =
  process.env.EXPO_PUBLIC_POSTHOG_HOST ??
  Constants.expoConfig?.extra?.EXPO_PUBLIC_POSTHOG_HOST ??
  "https://eu.i.posthog.com";

export const configuredApiUrl =
  process.env.EXPO_PUBLIC_API_URL ??
  Constants.expoConfig?.extra?.EXPO_PUBLIC_API_URL ??
  "http://127.0.0.1:8787";
export const configuredPlaceSearchUrl =
  process.env.EXPO_PUBLIC_PLACE_SEARCH_URL ??
  Constants.expoConfig?.extra?.EXPO_PUBLIC_PLACE_SEARCH_URL ??
  "https://photon.komoot.io/api";

export const resolveApiUrl = () => {
  const normalized = configuredApiUrl.replace(/\/$/, "");
  if (Platform.OS !== "android" || !normalized.includes("127.0.0.1")) {
    return normalized;
  }

  const fallbackHost =
    process.env.EXPO_PUBLIC_ANDROID_API_HOST ??
    Constants.expoConfig?.extra?.EXPO_PUBLIC_ANDROID_API_HOST ??
    Constants.expoConfig?.hostUri?.split(":")[0] ??
    "";
  const fallbackPort =
    process.env.EXPO_PUBLIC_ANDROID_API_PORT ??
    Constants.expoConfig?.extra?.EXPO_PUBLIC_ANDROID_API_PORT ??
    "8787";
  if (!fallbackHost) return normalized;

  try {
    const parsed = new URL(normalized);
    parsed.hostname = fallbackHost;
    parsed.port = fallbackPort;
    return parsed.toString().replace(/\/$/, "");
  } catch {
    const host = fallbackHost.split(":")[0];
    return `http://${host}:${fallbackPort}`;
  }
};

export const API_URL = resolveApiUrl();

export const PLACE_SEARCH_URL = configuredPlaceSearchUrl.replace(/\/$/, "");
// photon.komoot.io answers 403 to okhttp's default User-Agent, which React
// Native sends on Android. A generic one names the app only, never the user.
export const PLACE_SEARCH_HEADERS: Readonly<Record<string, string>> = {
  "User-Agent": `Bespotted/${Constants.expoConfig?.version ?? "unknown"} (+https://be-spotted.org)`,
};
export const configuredTileBaseUrl =
  process.env.EXPO_PUBLIC_TILE_BASE_URL ??
  Constants.expoConfig?.extra?.EXPO_PUBLIC_TILE_BASE_URL ??
  `${API_URL}/tiles`;
export const TILE_BASE_URL = configuredTileBaseUrl.replace(/\/$/, "");
const configuredAppSchemes = [Constants.expoConfig?.scheme ?? []].flat();
export const APP_LINK_SCHEME = configuredAppSchemes[0] || "bespotted";
// The app id's own scheme (app.config.ts): a Play copy of an older build on
// the same phone also opens bespotted:// and could take the sign-in return.
const AUTH_SCHEME =
  Constants.expoConfig?.android?.package ??
  Constants.expoConfig?.ios?.bundleIdentifier ??
  APP_LINK_SCHEME;
export const AUTH_REDIRECT_URL = makeRedirectUri({
  scheme: AUTH_SCHEME,
  path: "sso-callback",
});
export const spotDeepLinkFor = spotWebLinkFor;
export const spotIdFromDeepLink = (url: string) => {
  try {
    const parsed = Linking.parse(url);
    return spotIdFromDeepLinkParts(parsed.hostname, parsed.path);
  } catch {
    return null;
  }
};

export * from "./configConstants";

export const MAP_PROVIDERS: {
  id: MapProviderId;
  name: string;
  description: string;
  url: string;
  fallbackUrl: string;
  dark: boolean;
}[] = [
  {
    id: "bespotted-liberty",
    name: "Light map",
    description: "A clear daylight map.",
    url: "https://tiles.openfreemap.org/styles/liberty",
    fallbackUrl: `${TILE_BASE_URL}/styles/liberty`,
    dark: false,
  },
  {
    id: "bespotted-dark",
    name: "Dark map",
    description: "A low-glare map for the evening.",
    url: "https://tiles.openfreemap.org/styles/dark",
    fallbackUrl: `${TILE_BASE_URL}/styles/dark`,
    dark: true,
  },
];
