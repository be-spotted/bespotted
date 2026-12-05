import { useEffect } from "react";
import { Appearance, Platform } from "react-native";
import * as SystemUI from "expo-system-ui";

import { useUiTheme } from "../ui/theme/UiTheme";
import type { AppThemeMode } from "./types";

// The night mode Android draws its own parts in: the app's theme, or the
// system's when the app follows it. The bar icons of the app and of every
// modal window follow it (plugins/withAndroidActivity.js).
export const androidColorScheme = (themeMode: AppThemeMode, dark: boolean) =>
  themeMode === "system" ? "unspecified" : dark ? "dark" : "light";

// The navigation bar on every layer: its icons from the night mode above, and
// with edge-to-edge off (release builds) the band itself shows the window's
// background, which takes the canvas colour.
export function SystemNavigationBar({ themeMode }: { themeMode: AppThemeMode }) {
  const { colors, dark } = useUiTheme();
  const scheme = androidColorScheme(themeMode, dark);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    Appearance.setColorScheme(scheme);
  }, [scheme]);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    void SystemUI.setBackgroundColorAsync(colors.canvas).catch(() => undefined);
  }, [colors.canvas]);
  return null;
}
