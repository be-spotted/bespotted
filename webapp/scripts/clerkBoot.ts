import { CLERK_JS_VARIANT, CLERK_JS_VERSION } from "../src/lib/clerkJs";

// The Clerk SDK only asks for clerk-js after the app bundle has run. These
// tags start that download, and the connections to Clerk and the API, while
// the bundle is still loading. The SDK finds the script by
// `data-clerk-js-script` and waits for it; clerk-js reads the key from it.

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

export function clerkJsUrl(host: string): string {
  return `https://${host}/npm/@clerk/clerk-js@${CLERK_JS_VERSION}/dist/clerk.${CLERK_JS_VARIANT}.browser.js`;
}

function httpsOrigin(url: string | undefined): string | null {
  try {
    const parsed = new URL(url ?? "");
    return parsed.protocol === "https:" ? parsed.origin : null;
  } catch {
    return null;
  }
}

// Scripts and API reads use anonymous connections, Clerk's session calls and
// photos use credentialed ones, so both kinds are opened ahead.
export function bootTags({ publishableKey, apiUrl }: { publishableKey?: string; apiUrl?: string }): string {
  const tags: string[] = [];
  const api = httpsOrigin(apiUrl);
  if (api) tags.push(`<link rel="preconnect" href="${api}" crossorigin />`, `<link rel="preconnect" href="${api}" />`);
  const host = clerkFrontendApi(publishableKey);
  if (host && publishableKey) {
    tags.push(
      `<link rel="preconnect" href="https://${host}" />`,
      `<script async crossorigin="anonymous" data-clerk-js-script="true" data-clerk-publishable-key="${attribute(publishableKey.trim())}" src="${clerkJsUrl(host)}"></script>`,
    );
  }
  return tags.join("\n    ");
}
