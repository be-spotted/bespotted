import { useCallback, useEffect, useMemo, useRef } from "react";
import { Keyboard } from "react-native";

import { createBespottedApiClient, type BespottedApi } from "../../../lib/api/client";
import type { AnalyticsPropertyValue } from "../../../lib/analyticsConsent";

export type TrackProperties = Record<string, AnalyticsPropertyValue>;
export type TrackEvent = (event: string, properties?: TrackProperties) => void;

type GetToken = (options?: { skipCache: true }) => Promise<string | null | undefined>;

export type MapSessionInput = {
  apiUrl: string;
  demo: boolean;
  guest: boolean;
  getToken?: GetToken;
  capture: (event: string, properties: TrackProperties) => void;
  onRequireAuth?: (reason: string) => void;
  onAccountRestricted?: (api: BespottedApi) => void;
  setSnack: (message: string) => void;
  signInRequiredMessage: string;
};

export function useMapSession({
  apiUrl,
  demo,
  guest,
  getToken,
  capture,
  onRequireAuth,
  onAccountRestricted,
  setSnack,
  signInRequiredMessage,
}: MapSessionInput) {
  const readOnlyGuest = guest;

  const getTokenRef = useRef(getToken);
  useEffect(() => {
    getTokenRef.current = getToken;
  }, [getToken]);
  const onAccountRestrictedRef = useRef(onAccountRestricted);
  useEffect(() => {
    onAccountRestrictedRef.current = onAccountRestricted;
  }, [onAccountRestricted]);

  const token = useCallback(
    async (skipCache = false) =>
      demo
        ? null
        : await getTokenRef.current?.(skipCache ? { skipCache: true } : undefined),
    [demo],
  );

  const api = useMemo(() => {
    const client: BespottedApi = createBespottedApiClient({
      baseUrl: apiUrl,
      getToken: token,
      refreshOnUnauthorized: !demo,
      onAccountRestricted: () => onAccountRestrictedRef.current?.(client),
    });
    return client;
  }, [apiUrl, demo, token]);

  const track = useCallback<TrackEvent>(
    (event, properties) => {
      capture(event, {
        mode: readOnlyGuest ? "guest" : demo ? "demo" : "authenticated",
        ...properties,
      });
    },
    [capture, demo, readOnlyGuest],
  );

  const requireAuth = useCallback(
    (reason: string) => {
      if (!readOnlyGuest) return false;
      Keyboard.dismiss();
      if (onRequireAuth) onRequireAuth(reason);
      else setSnack(signInRequiredMessage);
      return true;
    },
    [onRequireAuth, readOnlyGuest, setSnack, signInRequiredMessage],
  );

  return { api, readOnlyGuest, requireAuth, token, track };
}

