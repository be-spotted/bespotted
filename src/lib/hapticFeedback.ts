export type HapticKind = "toggle" | "send" | "sheetStop" | "publish" | "hold" | "cardSnap";

export type AndroidHapticType = "context-click" | "clock-tick" | "confirm" | "long-press";

export type HapticEngine = {
  androidHaptic: (type: AndroidHapticType) => Promise<void>;
  lightImpact: () => Promise<void>;
  successNotification: () => Promise<void>;
};

// Android uses the view haptics (performHapticFeedback) because the Vibrator
// based calls ignore the system "touch feedback" switch. iOS honours the
// system haptics setting itself.
const ANDROID_TYPES: Record<HapticKind, AndroidHapticType> = {
  cardSnap: "clock-tick",
  hold: "long-press",
  publish: "confirm",
  send: "context-click",
  sheetStop: "clock-tick",
  toggle: "context-click",
};

export function createHaptics(os: string, engine: HapticEngine | null) {
  return (kind: HapticKind): void => {
    if (!engine) return;
    let pending: Promise<void>;
    try {
      if (os === "android") pending = engine.androidHaptic(ANDROID_TYPES[kind]);
      else if (os === "ios")
        pending = kind === "publish" ? engine.successNotification() : engine.lightImpact();
      else return;
    } catch {
      return;
    }
    pending.catch(() => {});
  };
}
