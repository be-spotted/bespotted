import { AuthenticateWithRedirectCallback, ClerkProvider } from "@clerk/clerk-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { SessionGate } from "./auth/SessionGate";
import { CLERK_JS_VERSION } from "./clerkJs";
import { BASE_PATH, CLERK_KEY, SSO_CALLBACK_PATH } from "./config";
import { COPY } from "./copy";
import { GateLayout } from "./shell/GateLayout";
import { Notice } from "./ui/States";

// In memory only: no persister, so operator data never reaches browser storage.
// A page opened again within a minute draws from memory without asking; the
// refresh buttons and every decision still reload what they change.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false, staleTime: 60_000, gcTime: 5 * 60_000 },
  },
});

export function App() {
  if (!CLERK_KEY) {
    return <GateLayout><Notice tone="error">{COPY.configMissing}</Notice></GateLayout>;
  }
  const callback = window.location.pathname === SSO_CALLBACK_PATH;
  return (
    <ClerkProvider publishableKey={CLERK_KEY} afterSignOutUrl={BASE_PATH} clerkJSVersion={CLERK_JS_VERSION}>
      {callback ? (
        <AuthenticateWithRedirectCallback
          signInFallbackRedirectUrl={BASE_PATH}
          signUpFallbackRedirectUrl={BASE_PATH}
        />
      ) : (
        <QueryClientProvider client={queryClient}>
          <SessionGate />
        </QueryClientProvider>
      )}
    </ClerkProvider>
  );
}
