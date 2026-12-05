import { useSSO } from "@clerk/expo";
import { useState } from "react";
import type { AppLanguage } from "../../app/types";
import { defaultAppLanguage } from "../../i18n/defaultAppLanguage";
import { SIGN_IN_PROMPT_COPY } from "../../i18n/signInPromptCopy";
import { useAnalytics } from "../../lib/analytics";
import { AUTH_REDIRECT_URL } from "../../lib/config";
import {
  googleLoginErrorMessage,
  isGoogleLoginCancellation,
} from "./googleError";
import { appSignInFailureKind } from "./signInFailure";

// The shared failure text when the device is offline, else the Google one.
const failureMessage = (error: unknown, language: AppLanguage) =>
  appSignInFailureKind(error) === "offline"
    ? SIGN_IN_PROMPT_COPY[language].failures.offline
    : googleLoginErrorMessage(error, language);

export function useGoogleSignInFlow({
  language = defaultAppLanguage(),
  onSignedIn,
}: {
  language?: AppLanguage;
  onSignedIn?: () => void;
} = {}) {
  const { startSSOFlow } = useSSO();
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const analytics = useAnalytics();

  const activateSession = async (
    createdSessionId: string | null,
    setActive?: (params: { session: string }) => Promise<void>,
  ) => {
    if (!createdSessionId || !setActive) return false;
    await setActive({ session: createdSessionId });
    analytics.capture("auth_google_completed");
    onSignedIn?.();
    return true;
  };

  const signIn = async () => {
    setBusy(true);
    setErrorMessage("");
    analytics.capture("auth_google_started");
    analytics.capture("auth_google_browser_started");
    try {
      const { authSessionResult, createdSessionId, setActive } = await startSSOFlow({
        strategy: "oauth_google",
        redirectUrl: AUTH_REDIRECT_URL,
      });
      if (await activateSession(createdSessionId, setActive)) return;
      if (authSessionResult?.type === "cancel" || authSessionResult?.type === "dismiss") return;
      analytics.capture("auth_google_failed", { has_message: false });
      setErrorMessage(failureMessage(null, language));
    } catch (error: unknown) {
      if (isGoogleLoginCancellation(error)) return;
      analytics.capture("auth_google_failed", {
        has_message: !!(error as { message?: string } | null)?.message,
      });
      setErrorMessage(failureMessage(error, language));
    } finally {
      setBusy(false);
    }
  };

  return { busy, errorMessage, setErrorMessage, signIn };
}
