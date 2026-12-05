import type { AppThemeMode } from "@shared/app/types";

import { DEFAULT_THEME_MODE, SETTINGS_STORE } from "../lib/config";

export const storedThemeMode = (): AppThemeMode => {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SETTINGS_STORE) ?? "{}") as {
      themeMode?: AppThemeMode;
    };
    if (
      parsed.themeMode === "system" ||
      parsed.themeMode === "light" ||
      parsed.themeMode === "dark" ||
      parsed.themeMode === "oled"
    ) {
      return parsed.themeMode;
    }
  } catch {}
  return DEFAULT_THEME_MODE;
};
