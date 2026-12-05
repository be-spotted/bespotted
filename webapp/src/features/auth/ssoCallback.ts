import { signInFailureKind, type SignInFailureKind } from "@shared/features/auth/signInFailure";

export const SIGN_IN_PATH = "/sign-in";

export type CallbackClerk = {
  handleRedirectCallback: (
    params: Record<string, string>,
    navigate: (to: string) => Promise<unknown>,
  ) => Promise<unknown>;
};

// Without these a callback Clerk cannot finish goes to its hosted sign-in
// page, which this instance answers with 403.
const PARAMS = {
  signInUrl: SIGN_IN_PATH,
  signUpUrl: SIGN_IN_PATH,
  continueSignUpUrl: SIGN_IN_PATH,
  signInFallbackRedirectUrl: "/",
  signUpFallbackRedirectUrl: "/",
};

/**
 * Finishes the Google sign-in. Null means Clerk signed the person in and is
 * leaving the page itself; anything else is why it could not.
 */
export async function runSsoCallback(
  clerk: CallbackClerk | undefined,
  browser: () => { online: boolean; cookies: boolean },
): Promise<SignInFailureKind | null> {
  if (!clerk) return "unknown";
  // Clerk only asks to navigate when the sign-in did not complete.
  let refused = false;
  try {
    await clerk.handleRedirectCallback(PARAMS, async () => {
      refused = true;
    });
  } catch (error) {
    console.error("Google sign-in callback failed", error);
    return signInFailureKind(error, browser());
  }
  return refused ? "unknown" : null;
}
