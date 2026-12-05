// The clerk-js build the app loads. index.html starts this exact file before
// the app bundle runs (scripts/clerkBoot.ts) and ClerkProvider asks for the
// same URL, so the SDK adopts that script instead of adding its own.
// An exact version avoids the uncached redirect behind the major-version URL.
// Bump it with @clerk/clerk-react (the CDN lists versions under /npm/@clerk/clerk-js@5).
export const CLERK_JS_VERSION = "5.128.2";
// The app draws its own sign-in screens, so the build without Clerk's UI
// components is enough; it still carries the bot-protection captcha.
export const CLERK_JS_VARIANT = "headless";
