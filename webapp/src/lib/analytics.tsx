import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  ANALYTICS_CONSENT_STORAGE_KEY,
  type AnalyticsConsentPreference,
  type AnalyticsPropertyValue,
  parseAnalyticsConsent,
  serializeAnalyticsConsent,
} from "@shared/lib/analyticsConsent";

import { POSTHOG_HOST, POSTHOG_KEY } from "./config";
import { entryContext } from "./entryContext";
import { readStoredValue } from "./storedValue";
import {
  createPostHogWebClient,
  forgetPostHogInstall,
  type PostHogWebClient,
} from "./posthogWeb";
import { listenForWebErrors } from "./webErrors";

export type AnalyticsProperties = Record<string, AnalyticsPropertyValue>;

// Off until the person opts in, like the app. Without a build key nothing is
// ever sent, and the consent prompt is not shown. Consent is stored under the
// same key the app uses.
type AnalyticsContextValue = {
  capture: (event: string, properties?: AnalyticsProperties) => void;
  captureReportedBug: (properties?: AnalyticsProperties) => void;
  consent: AnalyticsConsentPreference;
  consentDecided: boolean;
  consentLoaded: boolean;
  configured: boolean;
  setContextProperties: (properties: AnalyticsProperties) => void;
  setConsent: (granted: boolean) => Promise<void>;
};

const noCapture = () => {};

const AnalyticsContext = React.createContext<AnalyticsContextValue>({
  capture: noCapture,
  captureReportedBug: noCapture,
  consent: "denied",
  consentDecided: false,
  consentLoaded: false,
  configured: false,
  setContextProperties: noCapture,
  setConsent: async () => {},
});

export const useAnalytics = () => React.useContext(AnalyticsContext);

export function AnalyticsProvider({ children }: React.PropsWithChildren) {
  const [consent, setConsentState] = useState<AnalyticsConsentPreference>(() =>
    parseAnalyticsConsent(readStoredValue(ANALYTICS_CONSENT_STORAGE_KEY)),
  );
  const consentLoaded = true;
  const [consentDecided, setConsentDecided] = useState(() => {
    const stored = readStoredValue(ANALYTICS_CONSENT_STORAGE_KEY);
    return stored === "granted" || stored === "denied";
  });
  const clientRef = useRef<PostHogWebClient | null>(null);
  const contextRef = useRef<AnalyticsProperties>({ mode: "guest" });
  const openedRef = useRef(false);

  useEffect(() => {
    if (!POSTHOG_KEY || consent !== "granted") return;
    const client = createPostHogWebClient({
      key: POSTHOG_KEY,
      host: POSTHOG_HOST,
      baseProperties: () => ({ ...entryContext(), ...contextRef.current }),
    });
    clientRef.current = client;
    const stopErrors = listenForWebErrors(client.captureException);
    if (!openedRef.current) {
      openedRef.current = true;
      client.capture("app_opened");
    }
    return () => {
      stopErrors();
      client.shutdown();
      if (clientRef.current === client) clientRef.current = null;
    };
  }, [consent]);

  // Another tab changed the choice: follow it, so a withdrawal stops every tab.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== ANALYTICS_CONSENT_STORAGE_KEY) return;
      setConsentDecided(event.newValue === "granted" || event.newValue === "denied");
      setConsentState(parseAnalyticsConsent(event.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // State first: an account's stored choice applied after sign-in must land in
  // the same render that lifts the legal check, or the prompt flashes open.
  const setConsent = useCallback(async (granted: boolean) => {
    if (!granted) forgetPostHogInstall();
    setConsentState(granted ? "granted" : "denied");
    setConsentDecided(true);
    try {
      await AsyncStorage.setItem(
        ANALYTICS_CONSENT_STORAGE_KEY,
        serializeAnalyticsConsent(granted),
      );
    } catch {
      // Blocked or full storage: the choice still holds for this visit.
    }
  }, []);

  const capture = useCallback((event: string, properties?: AnalyticsProperties) => {
    clientRef.current?.capture(event, properties);
  }, []);

  const setContextProperties = useCallback((properties: AnalyticsProperties) => {
    contextRef.current = { ...contextRef.current, ...properties };
  }, []);

  const value = useMemo<AnalyticsContextValue>(
    () => ({
      capture,
      // Crashes go out through listenForWebErrors; a bug report sends only
      // its own `bug_report_submitted` event.
      captureReportedBug: noCapture,
      consent,
      consentDecided,
      consentLoaded,
      configured: Boolean(POSTHOG_KEY),
      setContextProperties,
      setConsent,
    }),
    [capture, consent, consentDecided, consentLoaded, setConsent, setContextProperties],
  );

  return (
    <AnalyticsContext.Provider value={value}>{children}</AnalyticsContext.Provider>
  );
}
