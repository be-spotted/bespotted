import type { AppThemeMode } from "../../app/types";
import type { UiThemeName } from "../tokens/webTokens";

// The app's theme preference (Settings, DEFAULT_THEME_MODE on first run) as
// one of the three token themes. "system" follows the phone's scheme.
export const themeNameFor = (mode: AppThemeMode, systemDark: boolean): UiThemeName =>
  mode === "system" ? (systemDark ? "dark" : "light") : mode;

// A colour with an alpha layer, for the 8% pressed layer of the web's hover.
export const withAlpha = (hex: string, alpha: number) => {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return hex;
  const value = Number.parseInt(match[1], 16);
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  return `rgba(${channels.join(", ")}, ${Math.min(1, Math.max(0, alpha))})`;
};
