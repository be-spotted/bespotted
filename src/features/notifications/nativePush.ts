import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Linking, Platform } from "react-native";

import type { PushPermission } from "./pushPreferences";

export const PUSH_ANDROID_CHANNEL_ID = "followed-posts";

// Android push needs the Firebase config baked into the build. Without it the
// app shows no push UI at all instead of a toggle that cannot work.
const androidConfigured = Constants.expoConfig?.extra?.pushAndroidConfigured === true;

export const pushPlatform: "android" | "ios" | null =
  Platform.OS === "android" ? (androidConfigured ? "android" : null) : Platform.OS === "ios" ? "ios" : null;

let configured = false;

export async function configurePushNotifications(channelName: string) {
  if (!configured) {
    configured = true;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
  }
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(PUSH_ANDROID_CHANNEL_ID, {
      name: channelName,
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
}

const toPermission = (status: Notifications.NotificationPermissionsStatus): PushPermission => {
  if (status.granted) return "granted";
  if (status.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return "granted";
  return status.canAskAgain ? "undetermined" : "denied";
};

export async function readPushPermission(): Promise<PushPermission> {
  return toPermission(await Notifications.getPermissionsAsync());
}

export async function requestPushPermission(): Promise<PushPermission> {
  return toPermission(await Notifications.requestPermissionsAsync());
}

export async function readExpoPushToken() {
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  const token = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
  return token.data;
}

export async function clearDeliveredPushNotifications() {
  await Notifications.dismissAllNotificationsAsync().catch(() => undefined);
}

export function openSystemNotificationSettings() {
  void Linking.openSettings().catch(() => undefined);
}

export type PushTapHandler = (data: unknown, id: string) => void;

export function listenForPushTaps(onTap: PushTapHandler) {
  const handle = (response: Notifications.NotificationResponse | null) => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    onTap(response.notification.request.content.data, response.notification.request.identifier);
    Notifications.clearLastNotificationResponse();
  };
  const subscription = Notifications.addNotificationResponseReceivedListener(handle);
  handle(Notifications.getLastNotificationResponse());
  return () => subscription.remove();
}
