import { PostHog, PostHogPersistedProperty } from "posthog-react-native";

import { POSTHOG_HOST } from "./config";
import { redactPostHogEvent } from "./posthogPrivacy";

export function createConfiguredPostHog(apiKey: string) {
  return new PostHog(apiKey, {
    host: POSTHOG_HOST,
    captureAppLifecycleEvents: false,
    before_send: (event) => redactPostHogEvent(event),
    defaultOptIn: false,
    disableGeoip: true,
    disableRemoteFeatureFlags: false,
    disableSurveys: true,
    enableSessionReplay: false,
    errorTracking: {
      autocapture: {
        console: false,
        nativeCrashes: false,
        uncaughtExceptions: true,
        unhandledRejections: true,
      },
      exceptionSteps: { enabled: false },
    },
    personProfiles: "never",
    preloadFeatureFlags: false,
    sendFeatureFlagEvent: true,
    setDefaultPersonProperties: false,
  });
}

export async function disableAndResetPostHog(posthog: PostHog) {
  await posthog.optOut();
  posthog.reset([PostHogPersistedProperty.OptedOut]);
  posthog.setPersistedProperty(PostHogPersistedProperty.Queue, null);
  posthog.setPersistedProperty(PostHogPersistedProperty.LogsQueue, null);
}
