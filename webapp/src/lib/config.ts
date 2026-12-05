import type { MapProviderId } from "@shared/app/types";
import { spotIdFromDeepLinkParts } from "@shared/lib/deepLinks";

// Runtime config for the web app. Mirrors src/lib/config.ts formulas, but
// reads Vite env vars instead of Expo ones, because the RN file imports
// expo-* and react-native at runtime. All tunings come from the shared
// configConstants module re-exported below.

export const CLERK_KEY =
  (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined) ?? null;

export const configuredApiUrl =
  (import.meta.env.VITE_API_URL as string | undefined) ?? "http://127.0.0.1:8787";

export const configuredPlaceSearchUrl =
  (import.meta.env.VITE_PLACE_SEARCH_URL as string | undefined) ??
  "https://photon.komoot.io/api";

export const API_URL = configuredApiUrl.replace(/\/$/, "");

const configuredPostHogKey = (
  import.meta.env.VITE_POSTHOG_API_KEY as string | undefined
)?.trim();
// Only a public project key (phc_); without one the web app sends nothing.
export const POSTHOG_KEY = configuredPostHogKey?.startsWith("phc_") ? configuredPostHogKey : null;
export const POSTHOG_HOST = (
  (import.meta.env.VITE_POSTHOG_HOST as string | undefined) ?? "https://eu.i.posthog.com"
).replace(/\/$/, "");
export const PLACE_SEARCH_URL = configuredPlaceSearchUrl.replace(/\/$/, "");
// A browser sends its own User-Agent and does not let a page set one.
export const PLACE_SEARCH_HEADERS: Readonly<Record<string, string>> = {};
export const configuredTileBaseUrl =
  (import.meta.env.VITE_TILE_BASE_URL as string | undefined) ?? `${API_URL}/tiles`;
export const TILE_BASE_URL = configuredTileBaseUrl.replace(/\/$/, "");

export const AUTH_REDIRECT_URL = `${window.location.origin}/sso-callback`;

export const spotDeepLinkFor = (spotId: string) =>
  `${window.location.origin}/spots/${encodeURIComponent(spotId)}`;

export const spotIdFromDeepLink = (url: string) => {
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length !== 2) return null;
    return spotIdFromDeepLinkParts(null, parsed.pathname);
  } catch {
    return null;
  }
};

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

export * from "@shared/lib/configConstants";

export const APP_LINK_SCHEME = "bespotted";
