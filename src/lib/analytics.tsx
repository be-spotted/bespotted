import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PostHog } from "posthog-react-native";

import type { AppThemeMode } from "../app/types";
import {
  ANALYTICS_CONSENT_STORAGE_KEY,
  type AnalyticsConsentPreference,
  type AnalyticsPropertyValue,
  isSafeAnalyticsEventName,
  parseAnalyticsConsent,
  sanitizeAnalyticsProperties,
  serializeAnalyticsConsent,
} from "./analyticsConsent";
import { POSTHOG_API_KEY } from "./config";
import { deviceLanguage, technicalProperties } from "./analyticsTechnicalProperties";
import { PostHogFeatureFlagsProvider } from "./PostHogFeatureFlagsProvider";
import {
  createConfiguredPostHog,
  disableAndResetPostHog,
} from "./posthogClient";
import { useAnalyticsSession } from "./useAnalyticsSession";

export type AnalyticsProperties = Record<string, AnalyticsPropertyValue>;

type AnalyticsContextValue = {
  capture: (event: string, properties?: AnalyticsProperties) => void;
  captureError: (error: unknown, properties?: AnalyticsProperties) => void;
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
  captureError: noCapture,
  captureReportedBug: noCapture,
  consent: "denied",
  consentDecided: false,
  consentLoaded: false,
  configured: false,
  setContextProperties: () => {},
  setConsent: async () => {},
});

export const useAnalytics = () => React.useContext(AnalyticsContext);

export function AnalyticsProvider({
  children,
  themeMode,
}: React.PropsWithChildren<{ themeMode: AppThemeMode }>) {
  const [consent, setConsentState] =
    useState<AnalyticsConsentPreference>("denied");
  const [consentLoaded, setConsentLoaded] = useState(false);
  const [consentDecided, setConsentDecided] = useState(false);
  const [clientReady, setClientReady] = useState(false);
  const clientRef = useRef<PostHog | null>(null);
  const captureEnabledRef = useRef(false);
  const desiredConsentRef = useRef<AnalyticsConsentPreference>("denied");
  const contextPropertiesRef = useRef<AnalyticsProperties>({
    language: deviceLanguage,
    mode: "guest",
    theme_mode: themeMode,
  });
  const mountedRef = useRef(true);
  const configured = Boolean(POSTHOG_API_KEY);

  useEffect(() => {
    contextPropertiesRef.current = {
      ...contextPropertiesRef.current,
      theme_mode: themeMode,
    };
  }, [themeMode]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      captureEnabledRef.current = false;
    };
  }, []);

  const startClient = useCallback(async (clearExistingQueue = false) => {
    if (!POSTHOG_API_KEY || desiredConsentRef.current !== "granted") return;
    let client = clientRef.current;
    if (!client) {
      client = createConfiguredPostHog(POSTHOG_API_KEY);
      clientRef.current = client;
    }
    await client.ready();
    if (desiredConsentRef.current !== "granted") {
      await disableAndResetPostHog(client);
      return;
    }
    if (clearExistingQueue) await disableAndResetPostHog(client);
    if (desiredConsentRef.current !== "granted") return;
    await client.optIn();
    if (desiredConsentRef.current !== "granted") {
      await disableAndResetPostHog(client);
      return;
    }
    if (!mountedRef.current) return;
    captureEnabledRef.current = true;
    setClientReady(true);
  }, []);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(ANALYTICS_CONSENT_STORAGE_KEY)
      .then((storedValue) => {
        if (!active) return;
        const storedConsent = parseAnalyticsConsent(storedValue);
        setConsentDecided(storedValue === "granted" || storedValue === "denied");
        desiredConsentRef.current = storedConsent;
        setConsentState(storedConsent);
        if (storedConsent === "granted") {
          void startClient().catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setConsentLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [startClient]);

  const persistDenied = useCallback(async () => {
    try {
      await AsyncStorage.setItem(
        ANALYTICS_CONSENT_STORAGE_KEY,
        serializeAnalyticsConsent(false),
      );
    } catch (writeError) {
      try {
        await AsyncStorage.removeItem(ANALYTICS_CONSENT_STORAGE_KEY);
      } catch {
        throw writeError;
      }
    } finally {
      if (mountedRef.current) setConsentState("denied");
    }
  }, []);

  const setConsent = useCallback(
    async (granted: boolean) => {
      if (granted) {
        await AsyncStorage.setItem(
          ANALYTICS_CONSENT_STORAGE_KEY,
          serializeAnalyticsConsent(true),
        );
        desiredConsentRef.current = "granted";
        if (mountedRef.current) setConsentState("granted");
        if (mountedRef.current) setConsentDecided(true);
        await startClient(true);
        return;
      }

      desiredConsentRef.current = "denied";
      captureEnabledRef.current = false;
      if (mountedRef.current) setClientReady(false);
      let sdkError: unknown;
      if (clientRef.current) {
        try {
          await disableAndResetPostHog(clientRef.current);
        } catch (error) {
          sdkError = error;
        }
      }
      await persistDenied();
      if (mountedRef.current) setConsentDecided(true);
      if (sdkError) throw sdkError;
    },
    [persistDenied, startClient],
  );

  const setContextProperties = useCallback(
    (properties: AnalyticsProperties) => {
      contextPropertiesRef.current = {
        ...contextPropertiesRef.current,
        ...(sanitizeAnalyticsProperties(properties) ?? {}),
      };
    },
    [],
  );

  const sendSessionSummary = useCallback((properties: AnalyticsProperties) => {
    if (
      !captureEnabledRef.current ||
      desiredConsentRef.current !== "granted"
    ) {
      return;
    }
    clientRef.current?.capture(
      "app_session_summary",
      sanitizeAnalyticsProperties({
        ...technicalProperties,
        ...contextPropertiesRef.current,
        ...properties,
      }),
    );
    void clientRef.current?.flush();
  }, []);

  const { recordError, recordEvent, recordReportedBug } = useAnalyticsSession({
    enabled: clientReady && consent === "granted",
    sendSummary: sendSessionSummary,
  });

  const value = useMemo<AnalyticsContextValue>(
    () => ({
      capture: (event, properties) => {
        if (
          !clientReady ||
          !captureEnabledRef.current ||
          consent !== "granted" ||
          !isSafeAnalyticsEventName(event)
        ) {
          return;
        }
        const reviewedProperties = sanitizeAnalyticsProperties({
          ...technicalProperties,
          ...contextPropertiesRef.current,
          ...properties,
        });
        recordEvent(event, reviewedProperties);
        clientRef.current?.capture(event, reviewedProperties);
      },
      captureError: (error, properties) => {
        if (
          !clientReady ||
          !captureEnabledRef.current ||
          consent !== "granted"
        ) {
          return;
        }
        recordError();
        clientRef.current?.captureException(
          error,
          sanitizeAnalyticsProperties({
            ...technicalProperties,
            ...contextPropertiesRef.current,
            ...properties,
          }),
        );
      },
      captureReportedBug: (properties) => {
        if (
          !clientReady ||
          !captureEnabledRef.current ||
          consent !== "granted"
        ) {
          return;
        }
        const reviewedProperties = sanitizeAnalyticsProperties({
          ...technicalProperties,
          ...contextPropertiesRef.current,
          ...properties,
        });
        const error = new Error("User reported a bug through Bespotted feedback");
        error.name = "UserReportedBug";
        recordReportedBug();
        recordEvent("bug_report_submitted", reviewedProperties);
        clientRef.current?.capture("bug_report_submitted", reviewedProperties);
        clientRef.current?.captureException(error, reviewedProperties);
      },
      consent,
      consentDecided,
      consentLoaded,
      configured,
      setContextProperties,
      setConsent,
    }),
    [
      clientReady,
      configured,
      consent,
      consentDecided,
      consentLoaded,
      recordError,
      recordEvent,
      recordReportedBug,
      setConsent,
      setContextProperties,
    ],
  );

  return (
    <AnalyticsContext.Provider value={value}>
      <PostHogFeatureFlagsProvider
        client={clientRef.current}
        enabled={clientReady && consent === "granted"}
      >
        {children}
      </PostHogFeatureFlagsProvider>
    </AnalyticsContext.Provider>
  );
}
