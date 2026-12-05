import type { AppThemeMode, MapProviderId } from "../../app/types";
import { mapThemeColors } from "../../ui/theme/brandColors";

export type MapThemeTone = "light" | "dark" | "oled";

export function resolveMapThemeTone(
  themeMode: AppThemeMode,
  systemDark: boolean,
): MapThemeTone {
  if (themeMode === "oled") return "oled";
  if (themeMode === "dark") return "dark";
  if (themeMode === "light") return "light";
  return systemDark ? "dark" : "light";
}

export function mapProviderIdForTheme(
  themeMode: AppThemeMode,
  systemDark: boolean,
): MapProviderId {
  return resolveMapThemeTone(themeMode, systemDark) === "light"
    ? "bespotted-liberty"
    : "bespotted-dark";
}

export function mapTintColorForTheme(
  themeMode: AppThemeMode,
  systemDark: boolean,
): string | null {
  const tone = resolveMapThemeTone(themeMode, systemDark);
  if (tone === "oled") return null;
  return tone === "dark"
    ? mapThemeColors.darkTint
    : mapThemeColors.lightTint;
}
