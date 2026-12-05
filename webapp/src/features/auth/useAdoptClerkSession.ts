import { useEffect, useRef } from "react";
import { useClerk } from "@clerk/clerk-react";

import { useAnalytics } from "../../lib/analytics";
import { activateSession, adoptableSessionId } from "./clerkSession";

// Clerk may load signed out while the browser still holds an active session
// (see clerkSession.ts). Whenever Clerk's client shows one, the app takes it,
// so the member shell replaces the guest shell without a reload.
export function useAdoptClerkSession(isLoaded: boolean, isSignedIn: boolean | undefined) {
  const clerk = useClerk();
  const analytics = useAnalytics();
  // Kept across renders: a session that fails once is left to the prompt, so
  // Clerk signing it out again cannot start a loop.
  const tried = useRef(new Set<string>());

  useEffect(() => {
    if (!isLoaded || isSignedIn) return;
    let stopped = false;
    const adopt = () => {
      const id = adoptableSessionId(clerk.client);
      if (stopped || !id || tried.current.has(id)) return;
      tried.current.add(id);
      void activateSession(clerk, id).then((usable) =>
        analytics.capture(usable ? "auth_session_adopted" : "auth_session_unusable", { source: "load" }),
      );
    };
    // A degraded load gave up on Clerk's client request: ask for the client again.
    const refresh = () => {
      if (clerk.status !== "degraded") return;
      void clerk.client
        ?.reload()
        .then(adopt)
        .catch(() => undefined);
    };
    const stopListening = clerk.addListener(adopt);
    adopt();
    refresh();
    window.addEventListener("online", refresh);
    return () => {
      stopped = true;
      stopListening();
      window.removeEventListener("online", refresh);
    };
  }, [analytics, clerk, isLoaded, isSignedIn]);
}
