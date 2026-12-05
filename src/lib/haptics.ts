import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

import { createHaptics, type AndroidHapticType } from "./hapticFeedback";

export type { HapticKind } from "./hapticFeedback";

const ANDROID_HAPTICS: Record<AndroidHapticType, Haptics.AndroidHaptics> = {
  "clock-tick": Haptics.AndroidHaptics.Clock_Tick,
  confirm: Haptics.AndroidHaptics.Confirm,
  "long-press": Haptics.AndroidHaptics.Long_Press,
  "context-click": Haptics.AndroidHaptics.Context_Click,
};

export const playHaptic = createHaptics(Platform.OS, {
  androidHaptic: (type) => Haptics.performAndroidHapticsAsync(ANDROID_HAPTICS[type]),
  lightImpact: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  successNotification: () =>
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
});
