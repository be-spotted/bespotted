export type SignInFailureKind = "offline" | "cookies" | "blocked" | "unknown";

const CODE = /^[A-Za-z0-9_-]{1,64}$/;
const NETWORK_MESSAGE = /failed to fetch|networkerror|load failed|network request failed/i;

/** Clerk's error code, or the error's name: never its message, which can hold personal data. */
export function signInErrorCode(error: unknown): string {
  const value = error as { errors?: { code?: unknown }[]; code?: unknown; name?: unknown } | null;
  const code = value?.errors?.[0]?.code ?? value?.code ?? value?.name;
  return typeof code === "string" && CODE.test(code) ? code : "unknown";
}

export function signInFailureKind(
  error: unknown,
  browser: { online: boolean; cookies: boolean },
): SignInFailureKind {
  if (!browser.online) return "offline";
  if (!browser.cookies) return "cookies";
  const code = signInErrorCode(error);
  const message = error instanceof Error ? error.message : "";
  if (code === "network_error" || code.startsWith("captcha_") || NETWORK_MESSAGE.test(message)) return "blocked";
  return "unknown";
}

/** In the app no cookies or blockers stand in the way: a network failure means no connection. */
export function appSignInFailureKind(error: unknown): SignInFailureKind {
  const code = signInErrorCode(error);
  const message = error instanceof Error ? error.message : "";
  return code === "network_error" || NETWORK_MESSAGE.test(message) ? "offline" : "unknown";
}
