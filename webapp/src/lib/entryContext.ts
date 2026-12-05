import type { AnalyticsPropertyValue } from "@shared/lib/analyticsConsent";

import {
  entrySource,
  inAppBrowser,
  landingKind,
  referrerKind,
  SOURCE_PARAMS,
} from "./entrySources";

const ENTRY_STORE = "bespotted.analytics.entry";

function deviceClass() {
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  if (!coarse) return "desktop";
  return Math.min(window.screen.width, window.screen.height) < 600 ? "phone" : "tablet";
}

function readEntry(): Record<string, AnalyticsPropertyValue> {
  return {
    entry_source: entrySource(window.location.search),
    referrer_kind: referrerKind(document.referrer, window.location.origin),
    landing_kind: landingKind(window.location.pathname),
  };
}

// Read when the app starts, before the sign-in redirect or a click changes the
// address. Nothing is stored until analytics is allowed.
const initialEntry = readEntry();
stripSourceTag();

/** The campaign tag this page was opened with, read from memory only. */
export const initialEntrySource = () => String(initialEntry.entry_source);

function stripSourceTag() {
  const url = new URL(window.location.href);
  if (!SOURCE_PARAMS.some((name) => url.searchParams.has(name))) return;
  SOURCE_PARAMS.forEach((name) => url.searchParams.delete(name));
  try {
    window.history.replaceState(window.history.state, "", url.href);
  } catch {
    // An unusual address (for example a path starting with //) keeps its tag.
  }
}

let cached: Record<string, AnalyticsPropertyValue> | null = null;

/**
 * The entry of this visit, kept for the tab once analytics is allowed, so the
 * sign-in redirect does not turn every visit into a Google one. The tag is
 * dropped from the address bar at start, so a link copied later does not
 * carry it on.
 */
export function entryContext(): Record<string, AnalyticsPropertyValue> {
  if (cached) return cached;
  let entry: Record<string, AnalyticsPropertyValue> = initialEntry;
  try {
    const stored = window.sessionStorage.getItem(ENTRY_STORE);
    if (stored) entry = JSON.parse(stored) as Record<string, AnalyticsPropertyValue>;
    else window.sessionStorage.setItem(ENTRY_STORE, JSON.stringify(initialEntry));
  } catch {
    // Without storage the entry of this page load is used.
  }
  cached = {
    ...entry,
    in_app_browser: inAppBrowser(navigator.userAgent),
    device_class: deviceClass(),
    platform: "web",
  };
  return cached;
}
