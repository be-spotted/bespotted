import type { SignInFailureKind } from "@shared/features/auth/signInFailure";

// The Google sign-in leaves the page, so whether it worked is only known on the
// next load. The tab remembers that a sign-in started, nothing more.
const SIGN_IN_STARTED = "bespotted.auth.started";

/** Only with analytics consent: the marker exists for the completion event. */
export function rememberSignInStart(analyticsAllowed: boolean) {
  if (!analyticsAllowed) return;
  try {
    window.sessionStorage.setItem(SIGN_IN_STARTED, "google");
  } catch {
    // Without storage the outcome is just not reported.
  }
}

/** True once after a sign-in started in this tab, then forgotten. */
export function takeSignInStart() {
  try {
    const started = window.sessionStorage.getItem(SIGN_IN_STARTED) !== null;
    window.sessionStorage.removeItem(SIGN_IN_STARTED);
    return started;
  } catch {
    return false;
  }
}

const SIGN_IN_FAILURE = "bespotted.auth.failure";
const FAILURE_KINDS: readonly SignInFailureKind[] = ["offline", "cookies", "blocked", "unknown"];

/** Why the return from Google did not sign the person in, for the prompt on the next page. */
export function rememberSignInFailure(kind: SignInFailureKind) {
  try {
    window.sessionStorage.setItem(SIGN_IN_FAILURE, kind);
  } catch {
    // Without storage the prompt opens without a reason.
  }
}

export function readSignInFailure(): SignInFailureKind | null {
  try {
    const kind = window.sessionStorage.getItem(SIGN_IN_FAILURE);
    return FAILURE_KINDS.find((known) => known === kind) ?? null;
  } catch {
    return null;
  }
}

export function clearSignInFailure() {
  try {
    window.sessionStorage.removeItem(SIGN_IN_FAILURE);
  } catch {
    // Nothing was stored.
  }
}
