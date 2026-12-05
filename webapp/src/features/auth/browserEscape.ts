import { inAppBrowser } from "../../lib/entrySources";

// Google refuses OAuth inside embedded web views, so these visitors first need
// the page in a real browser.
export const inEmbeddedBrowser = () =>
  typeof navigator !== "undefined" && inAppBrowser(navigator.userAgent) !== "none";

export const isAndroid = (userAgent: string) => /android/i.test(userAgent);

export const isIos = (userAgent: string) => /iphone|ipad|ipod/i.test(userAgent);

// Carried by the escaped address, so the page opened in the real browser shows
// the sign-in prompt by itself.
export const SIGN_IN_MARKER = "signin";

// No package, so Android hands the https page to the default browser. The
// fragment is dropped because `#Intent` takes its place.
export function browserIntentUrl(href: string) {
  const url = new URL(href);
  return (
    `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;` +
    `S.browser_fallback_url=${encodeURIComponent(url.origin + url.pathname + url.search)};end`
  );
}

// iOS 17 and newer open this in Safari. Older systems ignore it, so the copy
// action stays next to it.
export const safariUrl = (href: string) => `x-safari-${href}`;

// The page opened in the real browser keeps where the visit came from: the
// original campaign tag, or the in-app browser it escaped from.
export function escapeHref(href: string, source: string) {
  const url = new URL(href);
  url.searchParams.set("src", source);
  url.searchParams.set(SIGN_IN_MARKER, "1");
  return url.href;
}

/** The address without the sign-in marker, or null when it carries none. */
export function withoutSignInMarker(href: string) {
  const url = new URL(href);
  if (!url.searchParams.has(SIGN_IN_MARKER)) return null;
  url.searchParams.delete(SIGN_IN_MARKER);
  return url.href;
}

export const escapeSource = (initialSource: string, inAppKind: string) =>
  initialSource !== "none" ? initialSource : `inapp_${inAppKind}`;

// Consent can only come after sign-in, and the campaign tag lives in memory
// until then. Google's round trip reloads the page, so the address it returns
// to carries the tag again.
export function signedInReturnUrl(href: string, source: string) {
  if (source === "none") return href;
  const url = new URL(href);
  url.searchParams.set("src", source);
  return url.href;
}
