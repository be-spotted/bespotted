const env = import.meta.env;

export const CLERK_KEY = (env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined)?.trim() || null;

// Empty means the panel's own origin, where /api/ is proxied to the backend.
export const API_URL = ((env.VITE_API_URL as string | undefined) ?? "").trim().replace(/\/$/, "");

// The API's tile gateway, the fallback when OpenFreeMap itself fails. It
// answers cross-origin only to origins in the backend's CORS_ALLOWED_ORIGINS.
export const TILE_BASE_URL = ((env.VITE_TILE_BASE_URL as string | undefined) ?? "https://api.be-spotted.org/tiles")
  .trim()
  .replace(/\/$/, "");

export const BASE_PATH = env.BASE_URL;
export const SSO_CALLBACK_PATH = `${BASE_PATH}sso-callback`;

export const absoluteUrl = (path: string) => new URL(path, window.location.origin).href;
