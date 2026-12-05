import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking } from "react-native";

import type { AppLanguage } from "../../app/types";
import type { BespottedApi } from "../../lib/api/client";
import {
  clearDeliveredPushNotifications,
  configurePushNotifications,
  listenForPushTaps,
  pushPlatform,
  readExpoPushToken,
  readPushPermission,
  requestPushPermission,
} from "./nativePush";
import { operatorPanelLink } from "../moderation/operatorInboxRequest";
import { pushCopy } from "./pushCopy";
import {
  shouldOfferPushPrompt,
  type PushDeviceState,
  type PushPermission,
} from "./pushPreferences";
import { pushTargetFromData } from "./pushTarget";
import { setPushActions, setPushSnapshot, type PushError } from "./pushStore";
import { createPushSync } from "./pushSync";

const createNativePushSync = (platform: "android" | "ios") =>
  createPushSync({
    storage: AsyncStorage,
    readDevice: async () => {
      const token = await readExpoPushToken();
      return { token, registration: (locale) => ({ platform, token, locale }) };
    },
    clearTray: clearDeliveredPushNotifications,
  });

const pushSync = pushPlatform ? createNativePushSync(pushPlatform) : null;

export type PushNotificationsInput = {
  api: BespottedApi;
  userId: string;
  demo: boolean;
  language: AppLanguage;
  onOpenSpot: (spotId: string) => void;
  onOpenNotifications: () => void;
};

export function usePushNotifications({
  api,
  userId,
  demo,
  language,
  onOpenSpot,
  onOpenNotifications,
}: PushNotificationsInput) {
  const sync = demo ? null : pushSync;
  const [state, setState] = useState<PushDeviceState | null>(() => sync?.getState() ?? null);
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PushError>("");
  const [following, setFollowing] = useState<{ userId: string; count: number } | null>(null);
  const [foregroundCount, setForegroundCount] = useState(0);
  const apiRef = useRef(api);
  const onOpenSpotRef = useRef(onOpenSpot);
  const onOpenNotificationsRef = useRef(onOpenNotifications);

  useEffect(() => {
    apiRef.current = api;
    onOpenSpotRef.current = onOpenSpot;
    onOpenNotificationsRef.current = onOpenNotifications;
  }, [api, onOpenNotifications, onOpenSpot]);

  useEffect(() => {
    if (!sync) return;
    void configurePushNotifications(pushCopy(language).channelName).catch(() => undefined);
  }, [language, sync]);

  useEffect(() => {
    if (!sync) return;
    const unsubscribe = sync.subscribe(setState);
    void sync.load().then(setState);
    const refreshPermission = () =>
      void readPushPermission()
        .then(setPermission)
        .catch(() => setPermission((previous) => previous ?? "undetermined"));
    refreshPermission();
    const appState = AppState.addEventListener("change", (next) => {
      if (next !== "active") return;
      refreshPermission();
      setForegroundCount((count) => count + 1);
    });
    return () => {
      unsubscribe();
      appState.remove();
    };
  }, [sync]);

  const loaded = state !== null && permission !== null;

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

  useEffect(() => {
    if (!sync) return;
    const seen = new Set<string>();
    return listenForPushTaps((data, id) => {
      if (seen.has(id)) return;
      seen.add(id);
      const target = pushTargetFromData(data);
      if (target?.kind === "spot") onOpenSpotRef.current(target.spotId);
      else if (target?.kind === "operator") void Linking.openURL(operatorPanelLink(target.tab)).catch(() => undefined);
      else if (target?.kind === "notifications") onOpenNotificationsRef.current();
    });
  }, [sync]);

  const mayPrompt = Boolean(
    sync && loaded && state && userId && !state.users[userId] && state.launches >= 2,
  );

  const followingCount = following?.userId === userId ? following.count : null;
  const needsFollowCount = mayPrompt && permission !== "denied" && !followingCount;

  // Fetched only while a prompt is possible and the user follows nobody yet;
  // coming back to the app refreshes it, so a new follow is picked up.
  useEffect(() => {
    if (!needsFollowCount) return;
    let alive = true;
    void apiRef.current.users
      .get(userId)
      .then((profile) => {
        if (alive) setFollowing({ userId, count: profile.followingCount });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [foregroundCount, needsFollowCount, userId]);

  const decide = useCallback(
    async (wantEnabled: boolean) => {
      if (!sync || !userId || !permission) return;
      setBusy(true);
      try {
        let nextPermission = permission;
        if (wantEnabled && nextPermission !== "granted") {
          nextPermission = await requestPushPermission().catch(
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
  const promptVisible =
    mayPrompt &&
    state !== null &&
    shouldOfferPushPrompt({
      state,
      userId,
      followingCount: followingCount ?? 0,
      permission: permission ?? "undetermined",
    });

  useEffect(() => {
    setPushSnapshot({
      supported: Boolean(sync) && loaded,
      userId,
      enabled,
      permission: permission ?? "undetermined",
      busy,
      error,
      promptVisible,
    });
  }, [busy, enabled, error, loaded, permission, promptVisible, sync, userId]);
}
