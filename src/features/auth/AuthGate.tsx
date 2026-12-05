import { useAuth, useClerk, useUser } from "@clerk/expo";
import React, { useCallback, useEffect, useState } from "react";

import type { AppLanguage } from "../../app/types";
import { useAnalytics } from "../../lib/analytics";
import { BrandedLoadingScreen } from "../../ui/BrandedLoadingScreen";
import { MapScreen } from "../map/MapScreen";
import { authShape } from "./authShape";
import { lastAuthNow, readLastAuth, rememberAuthState, type LastAuth, type MemberSnapshot } from "./lastAuthState";
import { SignInPrompt } from "./SignInPrompt";
import { signInPromptReason } from "./signInPromptReason";
import { storedLoginLanguage } from "./useLoginLanguage";

const AUTH_LOAD_TIMEOUT_MS = 20_000;
// A request of the member's map before Clerk answers waits this long for the
// token, then fails as any request does, so a load that fails or hangs never
// leaves the map waiting with no word.
const EARLY_TOKEN_WAIT_MS = 15_000;

// Read while the app starts, before Clerk answers.
void readLastAuth();

const NO_HINT: LastAuth = { signedOut: false, member: null };

type ClerkUser = ReturnType<typeof useUser>["user"];

const snapshotOf = (user: NonNullable<ClerkUser>): MemberSnapshot => ({
  id: user.id,
  fullName: user.fullName,
  firstName: user.firstName,
  hasImage: user.hasImage,
  imageUrl: user.imageUrl,
});

type AuthAsk = { reason: string | null; language: AppLanguage };

type ClerkGateProps = {
  openAuthWhenReady: boolean;
  onAuthReady: () => void;
  onRetryAuth: () => void;
};

// webapp/src/features/auth/AuthGate.tsx: a guest uses the app without
// signing in; an action that needs an account opens the small sign-in prompt.
export function ClerkGate({
  openAuthWhenReady,
  onAuthReady,
  onRetryAuth,
}: ClerkGateProps) {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const [authAsk, setAuthAsk] = useState<AuthAsk | null>(null);
  const [authLoadTimedOut, setAuthLoadTimedOut] = useState(false);
  const [hint, setHint] = useState(() => lastAuthNow() ?? NO_HINT);
  const analytics = useAnalytics();
  useEffect(() => {
    let live = true;
    void readLastAuth().then((last) => {
      if (live) setHint(last);
    });
    return () => {
      live = false;
    };
  }, []);
  // Kept again when the name or photo changes, for the next start.
  const shown = isSignedIn && user ? JSON.stringify(snapshotOf(user)) : "";
  useEffect(() => {
    if (isLoaded) rememberAuthState(shown ? (JSON.parse(shown) as MemberSnapshot) : null, !!isSignedIn);
  }, [isLoaded, isSignedIn, shown]);
  useEffect(() => {
    if (isLoaded) {
      setAuthLoadTimedOut(false);
      return;
    }
    const timeout = setTimeout(() => {
      setAuthLoadTimedOut(true);
      analytics.capture("auth_load_timeout");
    }, AUTH_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [analytics, isLoaded]);
  // The language is read when the prompt opens: Settings may have changed it.
  const openPrompt = useCallback((reason: string | null) => {
    void storedLoginLanguage().then((language) => setAuthAsk({ reason, language }));
  }, []);
  useEffect(() => {
    if (isSignedIn) setAuthAsk(null);
  }, [isSignedIn]);
  useEffect(() => {
    if (!isLoaded || !openAuthWhenReady) return;
    if (!isSignedIn) openPrompt(null);
    onAuthReady();
  }, [isLoaded, isSignedIn, onAuthReady, openAuthWhenReady, openPrompt]);
  const requireAuth = useCallback(
    (reason: string) => {
      analytics.capture("auth_required", { reason });
      openPrompt(signInPromptReason(reason));
    },
    [analytics, openPrompt],
  );
  const retryAuth = useCallback(
    (reason: string) => {
      analytics.capture("auth_required", { reason, after_load_timeout: true });
      onRetryAuth();
    },
    [analytics, onRetryAuth],
  );
  const closeAuthPrompt = useCallback(() => setAuthAsk(null), []);
  // A guest seen signed out last time gets the map at once, as on the web
  // (webapp AuthGate.tsx), and a member seen signed in gets their own map;
  // the same map stays when Clerk agrees.
  const shape = authShape({ isLoaded, isSignedIn, timedOut: authLoadTimedOut, hintSignedOut: hint.signedOut, hintMember: !!hint.member });
  if (shape === "wait") return <BrandedLoadingScreen />;
  if (shape === "member") return <AuthenticatedMapScreen snapshot={hint.member} />;
  return (
    <>
      <MapScreen guest onRequireAuth={!isLoaded && authLoadTimedOut ? retryAuth : requireAuth} />
      {authAsk ? <SignInPrompt language={authAsk.language} reason={authAsk.reason} onClose={closeAuthPrompt} /> : null}
    </>
  );
}

type Auth = ReturnType<typeof useAuth>;

const tokenWithin =
  (getToken: Auth["getToken"]): Auth["getToken"] =>
  (...args) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Clerk has not answered")), EARLY_TOKEN_WAIT_MS);
      getToken(...args).then(
        (token) => {
          clearTimeout(timer);
          resolve(token);
        },
        (error: unknown) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    });

// Before Clerk answers, the member's map draws who it was from the device;
// its requests wait for Clerk's token (useAuth().getToken waits for the load).
// Log out and account deletion wait for Clerk: before it a sign-out is only
// queued and would be lost. Another person than the device remembered gets
// a map of their own.
function AuthenticatedMapScreen({ snapshot }: { snapshot: MemberSnapshot | null }) {
  const auth = useAuth();
  const clerk = useClerk();
  const clerkUser = useUser().user;
  const loaded = auth.isLoaded;
  return (
    <MapScreen
      key={auth.userId ?? snapshot?.id}
      auth={loaded ? auth : { ...auth, getToken: tokenWithin(auth.getToken) }}
      clerk={loaded ? clerk : undefined}
      clerkUser={clerkUser}
      memberSnapshot={loaded ? null : snapshot}
    />
  );
}
