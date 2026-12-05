import { useCallback, useLayoutEffect, useState } from "react";
import { ClerkProvider } from "@clerk/clerk-react";
import { QueryClientProvider } from "@tanstack/react-query";

import type { AppThemeMode } from "@shared/app/types";
import { OperationalFlagsProvider } from "@shared/lib/OperationalFlagsProvider";
import { createAppQueryClient } from "@shared/lib/query/queryClient";
import { AppTheme, ThemeModeContext } from "./theme";
import { CLERK_KEY } from "../lib/config";
import { CLERK_JS_VARIANT, CLERK_JS_VERSION } from "../lib/clerkJs";
import { storedThemeMode } from "./storedThemeMode";
import { readStoredFlags, storeFlags } from "./storedFlags";
import { AnalyticsProvider } from "../lib/analytics";
import { AlertHost } from "../ui/AlertHost";
import { PhotoViewerHost } from "../ui/PhotoViewer";
import { setBootSplashVisible } from "../ui/bootSplash";
import { ClerkGate } from "../features/auth/AuthGate";
import { takeSignInArrival } from "../features/auth/signInArrival";
import { MapScreen } from "../features/map/MapScreen";

// Read when the app starts, like the campaign tag, before anything copies the address.
const signInArrival = takeSignInArrival(window);

export default function AppRoot() {
  const [queryClient] = useState(createAppQueryClient);
  const [themeMode, setThemeMode] = useState<AppThemeMode>(storedThemeMode);
  const [initialFlags] = useState(readStoredFlags);
  const [openAuthWhenReady, setOpenAuthWhenReady] = useState(signInArrival);
  const consumePendingAuthPrompt = useCallback(() => setOpenAuthWhenReady(false), []);

  useLayoutEffect(() => {
    if (!CLERK_KEY) setBootSplashVisible(false);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeModeContext.Provider value={{ themeMode, setThemeMode }}>
        <AppTheme themeMode={themeMode}>
          <AnalyticsProvider>
            <OperationalFlagsProvider initialFlags={initialFlags} onFlags={storeFlags}>
              <div className="app-root">
                {CLERK_KEY ? (
                  <ClerkProvider
                    publishableKey={CLERK_KEY}
                    afterSignOutUrl="/"
                    clerkJSVersion={CLERK_JS_VERSION}
                    clerkJSVariant={CLERK_JS_VARIANT}
                  >
                    <ClerkGate
                      openAuthWhenReady={openAuthWhenReady}
                      onAuthReady={consumePendingAuthPrompt}
                    />
                  </ClerkProvider>
                ) : (
                  <MapScreen demo />
                )}
                <AlertHost />
                <PhotoViewerHost />
              </div>
            </OperationalFlagsProvider>
          </AnalyticsProvider>
        </AppTheme>
      </ThemeModeContext.Provider>
    </QueryClientProvider>
  );
}
