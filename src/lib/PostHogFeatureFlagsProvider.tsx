import React, { useEffect } from "react";
import type { PostHog } from "posthog-react-native";

// Loads PostHog's feature flags once analytics may run (the client has
// preloadFeatureFlags off). PostHog adds them to the events it sends; nothing
// in the app reads them.
export function PostHogFeatureFlagsProvider({
  children,
  client,
  enabled,
}: React.PropsWithChildren<{
  client: PostHog | null;
  enabled: boolean;
}>) {
  useEffect(() => {
    if (client && enabled) void client.reloadFeatureFlagsAsync().catch(() => undefined);
  }, [client, enabled]);
  return <>{children}</>;
}
