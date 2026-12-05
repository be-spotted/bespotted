import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth, useClerk, useUser } from "@clerk/clerk-react";

import { useBootSplash } from "../../ui/useBootSplash";
import { useAnalytics } from "../../lib/analytics";
import { authShape, signedOutHint } from "./authShape";
import { clearSignInFailure, takeSignInStart } from "./signInAttempt";
import { SignInPrompt } from "./SignInPrompt";
import { useAdoptClerkSession } from "./useAdoptClerkSession";
import { MapScreen } from "../map/MapScreen";

const AUTH_LOAD_TIMEOUT_MS = 20_000;

export function ClerkGate({
  openAuthWhenReady,
  onAuthReady,
}: {
  openAuthWhenReady?: boolean;
  onAuthReady?: () => void;
}) {
  const { isLoaded, isSignedIn } = useAuth();
  const analytics = useAnalytics();
  const [authLoadTimedOut, setAuthLoadTimedOut] = useState(false);
  // Read once at boot: a returning guest gets the shell and the feed without
  // waiting for Clerk's round trips.
  const [hintSignedOut] = useState(() => signedOutHint(document.cookie));
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const [authAsk, setAuthAsk] = useState<{ reason: string | null; returnTo?: string }>({ reason: null });
  useAdoptClerkSession(isLoaded, isSignedIn);

  useEffect(() => {
    if (isLoaded) {
      setAuthLoadTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setAuthLoadTimedOut(true);
      analytics.capture("auth_load_timeout");
    }, AUTH_LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [analytics, isLoaded]);

  useEffect(() => {
    if (!isSignedIn) return;
    setAuthPromptOpen(false);
    clearSignInFailure();
  }, [isSignedIn]);
  useEffect(() => {
    if (!isLoaded || !takeSignInStart()) return;
    analytics.capture(isSignedIn ? "auth_google_completed" : "auth_google_failed");
  }, [analytics, isLoaded, isSignedIn]);
  useEffect(() => {
    if (!authPromptOpen) setAuthAsk({ reason: null });
  }, [authPromptOpen]);

  useEffect(() => {
    if (!isLoaded || !openAuthWhenReady) return;
    if (!isSignedIn) setAuthPromptOpen(true);
    onAuthReady?.();
  }, [isLoaded, isSignedIn, onAuthReady, openAuthWhenReady]);

  const requireAuth = useCallback(
    (reason: string, returnTo?: string) => {
      analytics.capture("auth_required", { reason });
      setAuthAsk({ reason, returnTo });
      setAuthPromptOpen(true);
    },
    [analytics],
  );
  const closeAuthPrompt = useCallback(() => setAuthPromptOpen(false), []);
  // Every way in shows the prompt first: it carries the age line and the
  // Terms and Privacy links the law asks for before Google.
  const startSignIn = useCallback((returnTo?: string) => {
    analytics.capture("auth_required", { reason: "sign_in" });
    setAuthAsk({ reason: null, returnTo });
    setAuthPromptOpen(true);
  }, [analytics]);

  const shape = authShape({ isLoaded, isSignedIn, timedOut: authLoadTimedOut, hintSignedOut });
  useBootSplash(shape === "wait");

  if (shape === "wait") return null;
  if (shape === "member") return <AuthenticatedMapScreen />;
  return (
    <>
      <MapScreen
        guest
        authPromptOpen={authPromptOpen}
        onRequireAuth={requireAuth}
        onCloseAuthPrompt={closeAuthPrompt}
        onStartSignIn={startSignIn}
      />
      {authPromptOpen ? (
        <SignInPrompt reason={authAsk.reason} returnTo={authAsk.returnTo} onClose={closeAuthPrompt} />
      ) : null}
    </>
  );
}

function AuthenticatedMapScreen() {
  const { getToken, userId } = useAuth();
  const clerk = useClerk();
  const { user } = useUser();
  const auth = useMemo(() => ({ getToken, userId }), [getToken, userId]);
  const clerkUser = useMemo(
    () =>
      user
        ? {
            id: user.id,
            fullName: user.fullName,
            firstName: user.firstName,
            imageUrl: user.imageUrl,
            hasImage: user.hasImage,
            delete: () => user.delete(),
          }
        : null,
    [user],
  );
  return <MapScreen auth={auth} clerk={clerk} clerkUser={clerkUser} />;
}
