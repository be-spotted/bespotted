import { useCallback, useEffect, useRef, useState } from "react";

import type { AppLanguage } from "@shared/app/types";
import type { BespottedApi } from "@shared/lib/api/client";
import {
  NOTIFICATIONS_PUSH_PATH,
  type KeyValueStorage,
  type PushDeviceState,
  type PushPermission,
} from "@shared/features/notifications/pushPreferences";
import { setPushActions, setPushSnapshot, type PushError } from "@shared/features/notifications/pushStore";
import { createPushSync } from "@shared/features/notifications/pushSync";

import { openOperatorPanel, panelLinkForPushPath } from "./operatorAlertLink";
import {
  closeShownNotifications,
  listenForNotificationOpens,
  readWebPushDevice,
  requestWebPushPermission,
  webPushPermission,
  webPushRegistration,
  webPushSupport,
} from "./webPush";

const browserStorage: KeyValueStorage = {
  getItem: async (key) => window.localStorage.getItem(key),
  setItem: async (key, value) => window.localStorage.setItem(key, value),
};

let vapidPublicKey: string | null = null;

const webSync =
  typeof window !== "undefined" && webPushSupport() === "supported"
    ? createPushSync({
        storage: browserStorage,
        readDevice: () =>
          vapidPublicKey
            ? readWebPushDevice(vapidPublicKey)
            : Promise.reject(new Error("web push is not configured")),
        clearTray: closeShownNotifications,
        reloadBeforeEachTask: true,
      })
    : null;

const SPOT_PUSH_PATH = /^\/spots\/([A-Za-z0-9_-]{1,128})$/;

const openNotificationPath = (path: string) => {
  const panelLink = panelLinkForPushPath(path);
  if (panelLink) {
    openOperatorPanel(panelLink);
    return;
  }
  // A replace, not a push: the back history (lib/backHistory.ts) owns every
  // entry, and the post that opens gets its own.
  window.history.replaceState(window.history.state, "", path);
  window.dispatchEvent(new PopStateEvent("popstate", { state: { bespottedPush: true } }));
};

export function useWebPush({
  api,
  userId,
  demo,
  language,
  openNotifications,
  markNotificationsRead,
}: {
  api: BespottedApi;
  userId: string;
  demo: boolean;
  language: AppLanguage;
  openNotifications: () => void;
  markNotificationsRead: (spotId?: string) => Promise<void>;
}) {
  const sync = demo ? null : webSync;
  const [configured, setConfigured] = useState(Boolean(vapidPublicKey));
  const [state, setState] = useState<PushDeviceState | null>(() => sync?.getState() ?? null);
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PushError>("");
  const apiRef = useRef(api);
  const openNotificationsRef = useRef(openNotifications);
  const markReadRef = useRef(markNotificationsRead);

  useEffect(() => {
    apiRef.current = api;
    openNotificationsRef.current = openNotifications;
    markReadRef.current = markNotificationsRead;
  }, [api, markNotificationsRead, openNotifications]);

  useEffect(
    () =>
      listenForNotificationOpens((path) => {
        if (path === NOTIFICATIONS_PUSH_PATH) {
          openNotificationsRef.current();
          return;
        }
        const spotId = SPOT_PUSH_PATH.exec(path)?.[1];
        if (spotId) void markReadRef.current(spotId);
        openNotificationPath(path);
      }),
    [],
  );

  useEffect(() => {
    if (!userId || window.location.pathname !== NOTIFICATIONS_PUSH_PATH) return;
    window.history.replaceState(window.history.state, "", "/");
    openNotificationsRef.current();
  }, [userId]);

  useEffect(() => {
    const panelLink = panelLinkForPushPath(window.location.pathname);
    if (panelLink) window.location.replace(panelLink);
  }, []);

  useEffect(() => {
    if (!sync || configured) return;
    let alive = true;
    void apiRef.current.push
      .config()
      .then((config) => {
        if (!alive || !config.webPushPublicKey) return;
        vapidPublicKey = config.webPushPublicKey;
        setConfigured(true);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [configured, sync]);

  useEffect(() => {
    if (!sync || !configured) return;
    void webPushRegistration().catch(() => undefined);
    const unsubscribe = sync.subscribe(setState);
    void sync.load().then(setState);
    setPermission(webPushPermission());
    const refresh = () => {
      if (document.visibilityState === "visible") setPermission(webPushPermission());
    };
    document.addEventListener("visibilitychange", refresh);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [configured, sync]);

  const loaded = configured && state !== null && permission !== null;

  useEffect(() => {
    if (!sync || !loaded || !permission) return;
    let alive = true;
    void sync
      .setTarget({ userId, language, permission }, apiRef.current.push)
      .then((result) => {
        if (alive) setError(result);
      });
    return () => {
      alive = false;
    };
  }, [language, loaded, permission, sync, userId]);

  const decide = useCallback(
    async (wantEnabled: boolean) => {
      if (!sync || !userId || !permission) return;
      setBusy(true);
      try {
        let nextPermission = permission;
        if (wantEnabled && nextPermission !== "granted") {
          nextPermission = await requestWebPushPermission().catch(
            (): PushPermission => "undetermined",
          );
          setPermission(nextPermission);
        }
        const result = await sync.decide(
          userId,
          wantEnabled && nextPermission === "granted",
          { userId, language, permission: nextPermission },
          apiRef.current.push,
        );
        setError(result);
      } finally {
        setBusy(false);
      }
    },
    [language, permission, sync, userId],
  );

  useEffect(() => {
    setPushActions({
      enable: () => decide(true),
      disable: () => decide(false),
      dismissPrompt: () => decide(false),
    });
    return () => setPushActions(null);
  }, [decide]);

  const enabled = Boolean(userId && state?.users[userId]?.enabled && permission === "granted");

  useEffect(() => {
    setPushSnapshot({
      supported: Boolean(sync) && loaded,
      userId: demo ? "" : userId,
      enabled,
      permission: permission ?? "undetermined",
      busy,
      error,
      promptVisible: false,
    });
  }, [busy, demo, enabled, error, loaded, permission, sync, userId]);
}
