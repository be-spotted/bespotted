import { ClerkProvider } from "@clerk/expo";
import { QueryClientProvider } from "@tanstack/react-query";
import { resourceCache } from "@clerk/expo/resource-cache";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { AppThemeMode } from "./types";
import { AppOverlays } from "./AppOverlays";
import { AppTheme, ThemeModeContext } from "./theme";
import { AnalyticsProvider } from "../lib/analytics";
import { AnalyticsErrorBoundary } from "./AnalyticsErrorBoundary";
import { CLERK_KEY, DEFAULT_THEME_MODE, SETTINGS_STORE } from "../lib/config";
import { OperationalFlagsProvider } from "../lib/OperationalFlagsProvider";
import { createAppQueryClient } from "../lib/query/queryClient";
import { tokenCache } from "../lib/tokenCache";
import { ClerkGate } from "../features/auth/AuthGate";
import { useLoginLanguage } from "../features/auth/useLoginLanguage";
import { MapScreen } from "../features/map/MapScreen";
import { keepLapsedPictures } from "../lib/mediaUrl";

// The app caches every picture by its path (expo-image), so a list from the
// device keeps its lapsed picture addresses (mediaUrl.ts).
keepLapsedPictures();

export default function App() {
  const [queryClient] = useState(createAppQueryClient);
  const [themeMode, setThemeMode] = useState<AppThemeMode>(DEFAULT_THEME_MODE);
  const [clerkProviderKey, setClerkProviderKey] = useState(0);
  const [openAuthWhenReady, setOpenAuthWhenReady] = useState(false);
  const language = useLoginLanguage();

  const retryAuthAndOpen = useCallback(() => {
    setOpenAuthWhenReady(true);
    setClerkProviderKey((current) => current + 1);
  }, []);
  const consumePendingAuthPrompt = useCallback(() => {
    setOpenAuthWhenReady(false);
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(SETTINGS_STORE)
      .then((value) => {
        if (!value) return;
        const parsed = JSON.parse(value) as { themeMode?: AppThemeMode };
        if (
          parsed.themeMode === "system" ||
          parsed.themeMode === "light" ||
          parsed.themeMode === "dark" ||
          parsed.themeMode === "oled"
        ) {
          setThemeMode(parsed.themeMode);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <GestureHandlerRootView style={styles.root}>
        <SafeAreaProvider>
          <KeyboardProvider>
            <ThemeModeContext.Provider value={{ themeMode, setThemeMode }}>
              <OperationalFlagsProvider>
                <AnalyticsProvider themeMode={themeMode}>
                  <AppTheme themeMode={themeMode}>
                    <AppOverlays language={language}>
                      <AnalyticsErrorBoundary language={language}>
                        {CLERK_KEY ? (
                          <ClerkProvider
                            key={clerkProviderKey}
                            publishableKey={CLERK_KEY}
                            telemetry={false}
                            tokenCache={tokenCache}
                            __experimental_resourceCache={resourceCache}
                            // The app uses no Clerk native components. Syncing with
                            // Clerk's native SDK could swap the signed-in client for
                            // an empty one and sign people out (@clerk/expo #8960,
                            // #9222); without it Clerk keeps one client in JS.
                            __experimental_disableNativeClientSync
                          >
                            <ClerkGate
                              openAuthWhenReady={openAuthWhenReady}
                              onAuthReady={consumePendingAuthPrompt}
                              onRetryAuth={retryAuthAndOpen}
                            />
                          </ClerkProvider>
                        ) : (
                          <MapScreen demo />
                        )}
                      </AnalyticsErrorBoundary>
                    </AppOverlays>
                  </AppTheme>
                </AnalyticsProvider>
              </OperationalFlagsProvider>
            </ThemeModeContext.Provider>
          </KeyboardProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
