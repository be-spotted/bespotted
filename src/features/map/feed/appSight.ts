import { AppState } from "react-native";

import type { ScreenSight } from "./useSignedMediaRefresh";

// The app in front, for shared hooks that wait while it is out of sight.
export const APP_SIGHT: ScreenSight = {
  hidden: () => AppState.currentState !== "active",
  watchShown: (onShown) => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") onShown();
    });
    return () => subscription.remove();
  },
};
