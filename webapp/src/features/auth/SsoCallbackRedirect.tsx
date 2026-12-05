import { useEffect, useRef } from "react";
import { ClerkProvider, useAuth } from "@clerk/clerk-react";

import type { SignInFailureKind } from "@shared/features/auth/signInFailure";

import { CLERK_KEY } from "../../lib/config";
import { CLERK_JS_VARIANT, CLERK_JS_VERSION } from "../../lib/clerkJs";
import { setBootSplashVisible } from "../../ui/bootSplash";
import { rememberSignInFailure } from "./signInAttempt";
import { runSsoCallback, SIGN_IN_PATH, type CallbackClerk } from "./ssoCallback";

const SSO_CALLBACK_TIMEOUT_MS = 20_000;

// The sign-in prompt on the next page says why it did not work.
function leaveFailed(kind: SignInFailureKind) {
  rememberSignInFailure(kind);
  window.location.replace(SIGN_IN_PATH);
}

export function SsoCallbackRedirect() {
  useEffect(() => {
    if (!CLERK_KEY) window.location.replace("/");
  }, []);
  if (!CLERK_KEY) return null;
  return (
    <ClerkProvider
      publishableKey={CLERK_KEY}
      afterSignOutUrl="/"
      clerkJSVersion={CLERK_JS_VERSION}
      clerkJSVariant={CLERK_JS_VARIANT}
    >
      <SsoCallback />
    </ClerkProvider>
  );
}

function SsoCallback() {
  const { isLoaded } = useAuth();
  const captcha = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  useEffect(() => {
    const box = captcha.current;
    let timer = 0;
    const arm = () => {
      timer = window.setTimeout(() => leaveFailed("unknown"), SSO_CALLBACK_TIMEOUT_MS);
    };
    // Clerk marks the box while the person has to answer the bot check. That
    // can take longer than the timeout, and the splash would cover the question.
    const observer = new MutationObserver(() => {
      const asking = Boolean(box?.dataset.clInteractive);
      setBootSplashVisible(!asking);
      window.clearTimeout(timer);
      if (!asking) arm();
    });
    if (box) observer.observe(box, { attributes: true, attributeFilter: ["data-cl-interactive"] });
    arm();
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!isLoaded || started.current) return;
    started.current = true;
    // clerk-react's own callback swallows every error, so clerk-js is called directly.
    const clerk = (window as Window & { Clerk?: CallbackClerk }).Clerk;
    void runSsoCallback(clerk, () => ({ online: navigator.onLine, cookies: navigator.cookieEnabled })).then(
      (failure) => {
        if (failure) leaveFailed(failure);
      },
    );
  }, [isLoaded]);

  // A new account passes Clerk's bot check here. Without this element clerk-js
  // falls back to an invisible check that cannot ask the person anything.
  return (
    <div className="sso-captcha">
      <div id="clerk-captcha" ref={captcha} />
    </div>
  );
}
