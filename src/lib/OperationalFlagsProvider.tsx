import React, { useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";

import { API_URL } from "./config";
import {
  DEFAULT_OPERATIONAL_FLAGS,
  parseOperationalFlags,
  type OperationalFlags,
} from "./featureFlags";

const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 5_000;

const OperationalFlagsContext = React.createContext<OperationalFlags>(
  DEFAULT_OPERATIONAL_FLAGS,
);

// `initialFlags` and `onFlags` let a host keep the last answer across loads,
// so a failed request does not hide what the account had (the web's rail).
export function OperationalFlagsProvider({
  children,
  initialFlags,
  onFlags,
}: React.PropsWithChildren<{ initialFlags?: OperationalFlags | null; onFlags?: (flags: OperationalFlags) => void }>) {
  const [flags, setFlags] = useState(initialFlags ?? DEFAULT_OPERATIONAL_FLAGS);
  const onFlagsRef = React.useRef(onFlags);
  onFlagsRef.current = onFlags;

  useEffect(() => {
    let active = true;
    let controller: AbortController | null = null;

    const refresh = async () => {
      controller?.abort();
      const nextController = new AbortController();
      controller = nextController;
      const timeout = setTimeout(
        () => nextController.abort(),
        REQUEST_TIMEOUT_MS,
      );
      try {
        const response = await fetch(`${API_URL}/api/runtime-config`, {
          headers: { Accept: "application/json" },
          signal: nextController.signal,
        });
        if (!response.ok) return;
        const parsed = parseOperationalFlags(await response.json());
        if (active && parsed) {
          setFlags(parsed);
          onFlagsRef.current?.(parsed);
        }
      } catch {
        // Keep the last known values. Write endpoints enforce switches too.
      } finally {
        clearTimeout(timeout);
      }
    };

    void refresh();
    const interval = setInterval(() => void refresh(), REFRESH_INTERVAL_MS);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      active = false;
      controller?.abort();
      clearInterval(interval);
      subscription.remove();
    };
  }, []);

  const value = useMemo(() => flags, [flags]);
  return (
    <OperationalFlagsContext.Provider value={value}>
      {children}
    </OperationalFlagsContext.Provider>
  );
}

export const useOperationalFlags = () =>
  React.useContext(OperationalFlagsContext);
