import { useEffect, useState } from "react";
import { useClerk, useSignIn } from "@clerk/clerk-react";

import { signInErrorCode, signInFailureKind, type SignInFailureKind } from "@shared/features/auth/signInFailure";
import { useLoginLanguage } from "@shared/features/auth/useLoginLanguage";
import { COPY } from "@shared/i18n/copy";
import { legalDocumentUrl } from "@shared/features/map/legal/legalDocuments";
import { AGE_LINE, LEGAL_LINK_LABEL } from "@shared/i18n/legalCopy";
import { SIGN_IN_PROMPT_COPY, signInPromptLine } from "@shared/i18n/signInPromptCopy";
import { Dialog } from "../../ui/Dialog";
import { useAnalytics } from "../../lib/analytics";
import { AUTH_REDIRECT_URL } from "../../lib/config";
import { initialEntrySource } from "../../lib/entryContext";
import { inEmbeddedBrowser, signedInReturnUrl } from "./browserEscape";
import { LegalLinks } from "../legal/LegalLinks";
import { OpenInBrowser } from "./OpenInBrowser";
import { adoptExistingSession, removeBlockingSessions } from "./clerkSession";
import { clearSignInFailure, readSignInFailure, rememberSignInStart } from "./signInAttempt";

// The one sign-in call to action for a guest: a small dialog over the page,
// opened by any control that needs an account. Signing in comes back to
// returnTo (the open post), else to the current address.
export function SignInPrompt({
  reason,
  returnTo,
  onClose,
}: {
  reason: string | null;
  returnTo?: string;
  onClose: () => void;
}) {
  const { signIn, isLoaded } = useSignIn();
  const clerk = useClerk();
  const analytics = useAnalytics();
  const language = useLoginLanguage();
  const t = COPY[language];
  const copy = SIGN_IN_PROMPT_COPY[language];
  const embedded = inEmbeddedBrowser();
  const [busy, setBusy] = useState(false);
  // A return from Google that did not sign in opens this prompt with the reason.
  // Forgotten once read, so a reload or a later prompt does not repeat it.
  const [failed, setFailed] = useState<SignInFailureKind | null>(readSignInFailure);
  useEffect(() => clearSignInFailure(), []);
  const [clerkMissing, setClerkMissing] = useState(false);

  // A tap before Clerk finished loading is not a failure once it has loaded.
  const clerkUnavailable = clerkMissing && !isLoaded;

  const startGoogle = async () => {
    setFailed(null);
    if (!isLoaded || !signIn) {
      setClerkMissing(true);
      return;
    }
    setClerkMissing(false);
    // Offline, clerk-js swallows the failed request and leaves for a stale Google address.
    if (!navigator.onLine) {
      setFailed("offline");
      return;
    }
    setBusy(true);
    const toGoogle = () =>
      signIn.authenticateWithRedirect({
        strategy: "oauth_google",
        redirectUrl: AUTH_REDIRECT_URL,
        redirectUrlComplete: signedInReturnUrl(returnTo ?? window.location.href, initialEntrySource()),
      });
    try {
      // Signed in already, only clerk-js has not noticed: the gate closes this prompt.
      if (await adoptExistingSession(clerk, { refresh: false })) {
        analytics.capture("auth_session_adopted", { source: "prompt" });
        return;
      }
      analytics.capture("auth_google_started");
      rememberSignInStart(analytics.configured && analytics.consent === "granted");
      try {
        await toGoogle();
      } catch (error) {
        if (signInErrorCode(error) !== "session_exists") throw error;
        if (await adoptExistingSession(clerk, { refresh: true })) {
          analytics.capture("auth_session_adopted", { source: "session_exists" });
          return;
        }
        await removeBlockingSessions(clerk);
        await toGoogle();
      }
    } catch (error) {
      // Clerk's OAuth does not reach catch on user cancel.
      const kind = signInFailureKind(error, { online: navigator.onLine, cookies: navigator.cookieEnabled });
      console.error("Google sign-in failed", error);
      analytics.capture("auth_google_error", { code: signInErrorCode(error), kind });
      setFailed(kind);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={copy.title}
      className="sign-in-prompt"
      onClose={onClose}
      secondary={{ label: copy.dismiss, onClick: onClose }}
      tertiary={
        reason === "report"
          ? {
              label: LEGAL_LINK_LABEL[language].report,
              onClick: () => window.open(legalDocumentUrl("report", language), "_blank", "noopener,noreferrer"),
            }
          : undefined
      }
      primary={clerkUnavailable ? { label: t.appErrorRetry, onClick: () => window.location.reload() } : undefined}
    >
      <p className="dialog-text">{signInPromptLine(language, reason)}</p>
      {/* Read before the button that goes to Google, as the law asks. */}
      <LegalLinks language={language} lead={AGE_LINE[language]} documents={["terms", "privacy"]} />
      {embedded ? (
        <OpenInBrowser language={language} />
      ) : (
        <button type="button" className="google-sign-in-button" disabled={busy} onClick={startGoogle}>
          {busy ? (
            <span className="google-button-spinner" />
          ) : (
            <span className="google-sign-in-icon-box">
              <img className="google-sign-in-icon-image" src="/google-g-logo.png" alt="" width={18} height={18} />
            </span>
          )}
          <span className="md-title-medium google-sign-in-text">{t.loginWithGoogle}</span>
        </button>
      )}
      {failed || clerkUnavailable ? (
        <p className="inline-error" aria-live="polite">
          {failed && failed !== "unknown" ? copy.failures[failed] : t.loginGoogleFailed}
        </p>
      ) : null}
    </Dialog>
  );
}
