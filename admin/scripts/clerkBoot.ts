// The Clerk SDK only asks for clerk-js after the panel's own bundle has run.
// A script tag in index.html starts that download while the bundle is still
// loading. The SDK finds the tag by `data-clerk-js-script` and waits for it
// instead of adding its own, and clerk-js reads the key from its attribute.

import { CLERK_JS_VERSION } from "../src/clerkJs.ts";

const KEY = /^pk_(live|test)_([A-Za-z0-9+/=_-]+)$/;
const HOST = /^[a-z0-9.-]+(:\d+)?$/i;

export function clerkFrontendApi(publishableKey: string | undefined): string | null {
  const match = KEY.exec(publishableKey?.trim() ?? "");
  if (!match) return null;
  let decoded: string;
  try {
    decoded = atob(match[2]);
  } catch {
    return null;
  }
  if (!decoded.endsWith("$")) return null;
  const host = decoded.slice(0, -1);
  return HOST.test(host) ? host : null;
}

const attribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

// Same URL as the SDK builds (`clerkJsScriptUrl` in @clerk/shared) from the
// `clerkJSVersion` the panel passes to ClerkProvider.
export function clerkBootTags(publishableKey: string | undefined, clerkJsVersion = CLERK_JS_VERSION): string {
  const host = clerkFrontendApi(publishableKey);
  if (!host || !publishableKey) return "";
  const origin = `https://${host}`;
  const src = `${origin}/npm/@clerk/clerk-js@${clerkJsVersion}/dist/clerk.browser.js`;
  return [
    `<link rel="preconnect" href="${origin}" />`,
    `<script async crossorigin="anonymous" data-clerk-js-script="true" data-clerk-publishable-key="${attribute(publishableKey.trim())}" src="${src}"></script>`,
  ].join("\n    ");
}
