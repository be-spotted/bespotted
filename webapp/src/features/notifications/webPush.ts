import {
  NOTIFICATIONS_PUSH_PATH,
  type PushPermission,
} from "@shared/features/notifications/pushPreferences";
import type { PushDevice } from "@shared/features/notifications/pushSync";
import { appWorkerRegistration } from "../../lib/appWorker";
import { panelLinkForPushPath } from "./operatorAlertLink";

const SPOT_PATH = /^\/spots\/[A-Za-z0-9_-]{1,128}$/;
const OPEN_PATH_MESSAGE = "bespotted:open-path";

export type WebPushSupport = "supported" | "install-first" | "unsupported";

const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

// Web push on iOS needs 16.4 or newer.
const iosSupportsWebPush = () => {
  const match = /OS (\d+)_(\d+)/.exec(navigator.userAgent);
  if (!match) return true;
  const major = Number(match[1]);
  return major > 16 || (major === 16 && Number(match[2]) >= 4);
};

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** iOS Safari only offers web push to an app added to the Home Screen (16.4+). */
export function webPushSupport(): WebPushSupport {
  if (typeof window === "undefined") return "unsupported";
  if (isIos() && !isStandalone()) return iosSupportsWebPush() ? "install-first" : "unsupported";
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
    ? "supported"
    : "unsupported";
}

export function webPushPermission(): PushPermission {
  if (!("Notification" in window)) return "denied";
  if (Notification.permission === "granted") return "granted";
  return Notification.permission === "denied" ? "denied" : "undetermined";
}

/** Must be the first await in a click handler, or Safari ignores it. */
export async function requestWebPushPermission(): Promise<PushPermission> {
  const result = await Notification.requestPermission();
  return result === "granted" ? "granted" : result === "denied" ? "denied" : "undetermined";
}

export function webPushRegistration() {
  return appWorkerRegistration();
}

const base64UrlToBytes = (value: string) => {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
};

// Some browsers do not expose the subscription's key. Then keep the
// subscription instead of replacing it on every page load.
const keyDiffers = (subscription: PushSubscription, expected: Uint8Array) => {
  const current = subscription.options?.applicationServerKey;
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length !== expected.length || bytes.some((byte, index) => byte !== expected[index]);
};

export async function readWebPushDevice(publicKey: string): Promise<PushDevice> {
  const worker = await webPushRegistration();
  const key = base64UrlToBytes(publicKey);
  let subscription = await worker.pushManager.getSubscription();
  if (subscription && keyDiffers(subscription, key)) {
    await subscription.unsubscribe().catch(() => false);
    subscription = null;
  }
  subscription ??= await worker.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
  const json = subscription.toJSON();
  const endpoint = json.endpoint;
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!endpoint || !p256dh || !auth) throw new Error("incomplete push subscription");
  return {
    token: endpoint,
    registration: (locale) => ({ platform: "web", endpoint, keys: { p256dh, auth }, locale }),
  };
}

export async function closeShownNotifications() {
  const worker = await navigator.serviceWorker.getRegistration("/");
  const shown = (await worker?.getNotifications()) ?? [];
  for (const notification of shown) notification.close();
}

export function listenForNotificationOpens(onPath: (path: string) => void) {
  if (!("serviceWorker" in navigator)) return () => undefined;
  const handle = (event: MessageEvent) => {
    const data: unknown = event.data;
    if (typeof data !== "object" || data === null) return;
    const message = data as { type?: unknown; path?: unknown };
    if (message.type !== OPEN_PATH_MESSAGE || typeof message.path !== "string") return;
    if (
      SPOT_PATH.test(message.path) ||
      panelLinkForPushPath(message.path) ||
      message.path === NOTIFICATIONS_PUSH_PATH
    ) {
      onPath(message.path);
    }
  };
  navigator.serviceWorker.addEventListener("message", handle);
  return () => navigator.serviceWorker.removeEventListener("message", handle);
}
