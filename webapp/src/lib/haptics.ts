import type { HapticKind } from "@shared/lib/hapticFeedback";

export type WebHapticKind = HapticKind | "cardSnap" | "hold";

// The web has one tool, navigator.vibrate: Chrome on Android has it, Safari
// does not, and it gives a length only, no kind of tick. So each kind is one
// short pulse; the app's own kinds are in src/lib/hapticFeedback.ts.
export const WEB_HAPTIC_MS: Record<WebHapticKind, number> = {
  cardSnap: 8,
  hold: 12,
  publish: 14,
  send: 10,
  sheetStop: 8,
  toggle: 10,
};

type Vibrate = (ms: number) => unknown;

export function createWebHaptics(vibrate: Vibrate | null) {
  return (kind: WebHapticKind): void => {
    if (!vibrate) return;
    try {
      // Chrome refuses it before the first tap on the page and throws nothing.
      vibrate(WEB_HAPTIC_MS[kind]);
    } catch {
      // A browser that blocks it must not break the action it answers.
    }
  };
}

const vibrate: Vibrate | null =
  typeof navigator !== "undefined" && typeof navigator.vibrate === "function" ? (ms) => navigator.vibrate(ms) : null;

export const playHaptic = createWebHaptics(vibrate);
