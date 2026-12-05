import React, { createContext, useEffect, useLayoutEffect, useMemo } from "react";

import { brandColors } from "@shared/ui/theme/brandColors";
import type { AppThemeMode } from "@shared/app/types";

export type ThemeColors = {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  inverseSurface: string;
  inverseOnSurface: string;
  background: string;
  onBackground: string;
  surface: string;
  onSurface: string;
  surfaceVariant: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  elevation: {
    level0: string;
    level1: string;
    level2: string;
    level3: string;
    level4: string;
    level5: string;
  };
};

export const brand = brandColors;

const lightColors: ThemeColors = {
  primary: brandColors.purple,
  onPrimary: "#FFFFFF",
  primaryContainer: brandColors.lavenderMist,
  onPrimaryContainer: brandColors.deepNavy,
  secondary: "#4F526F",
  onSecondary: "#FFFFFF",
  secondaryContainer: "#E1E2EF",
  onSecondaryContainer: "#30344D",
  tertiary: "#65558F",
  onTertiary: "#FFFFFF",
  tertiaryContainer: "#E9DFFF",
  onTertiaryContainer: "#241047",
  inverseSurface: "#302E42",
  inverseOnSurface: "#F5F2FB",
  background: "#F9F7FC",
  onBackground: "#252333",
  surface: "#F9F7FC",
  onSurface: "#252333",
  surfaceVariant: "#E8E6EF",
  onSurfaceVariant: "#494657",
  outline: "#777484",
  outlineVariant: "#CAC7D5",
  elevation: {
    level0: "transparent",
    level1: "#F3F0FA",
    level2: "#EEEAF8",
    level3: "#EAE5F5",
    level4: "#E8E2F3",
    level5: "#E4DDF1",
  },
};

const darkColors: ThemeColors = {
  primary: brandColors.lightLavender,
  onPrimary: "#24104F",
  primaryContainer: brandColors.purple,
  onPrimaryContainer: brandColors.lavenderMist,
  secondary: "#C6CAE6",
  onSecondary: "#252A44",
  secondaryContainer: "#454A68",
  onSecondaryContainer: "#E3E6FF",
  tertiary: "#D2BEFF",
  onTertiary: "#342154",
  tertiaryContainer: "#4F3B77",
  onTertiaryContainer: "#F0E6FF",
  inverseSurface: "#F1EFF7",
  inverseOnSurface: "#2A2837",
  background: "#20243A",
  onBackground: "#F0EFF8",
  surface: brandColors.deepNavy,
  onSurface: "#F0EFF8",
  surfaceVariant: "#444B6A",
  onSurfaceVariant: "#D5D2E2",
  outline: "#A09CAE",
  outlineVariant: "#5E5B70",
  elevation: {
    level0: "transparent",
    level1: "#343B5B",
    level2: "#394160",
    level3: "#3E4667",
    level4: "#41496B",
    level5: "#464F72",
  },
};

const oledColors: ThemeColors = {
  primary: brandColors.lightLavender,
  onPrimary: "#24104F",
  primaryContainer: brandColors.purple,
  onPrimaryContainer: brandColors.lavenderMist,
  secondary: "#CBC5E2",
  onSecondary: "#252133",
  secondaryContainer: "#2B2636",
  onSecondaryContainer: "#E9E4F2",
  tertiary: "#D2BEFF",
  onTertiary: "#342154",
  tertiaryContainer: "#3E2F56",
  onTertiaryContainer: "#F0E6FF",
  inverseSurface: "#F4F1FA",
  inverseOnSurface: "#211E27",
  background: "#000000",
  onBackground: "#F4F1FA",
  surface: "#000000",
  onSurface: "#F4F1FA",
  surfaceVariant: "#17131F",
  onSurfaceVariant: "#CFC8D9",
  outline: "#91899C",
  outlineVariant: "#36303E",
  elevation: {
    level0: "transparent",
    level1: "#08070B",
    level2: "#0D0B12",
    level3: "#121017",
    level4: "#15121B",
    level5: "#191620",
  },
};

export const ThemeModeContext = createContext<{
  themeMode: AppThemeMode;
  setThemeMode: (mode: AppThemeMode) => void;
}>({
  themeMode: "system",
  setThemeMode: () => {},
});

export const useSystemDark = () => {
  const [systemDark, setSystemDark] = React.useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener("change", handler);
    return () => query.removeEventListener("change", handler);
  }, []);
  return systemDark;
};

const varsFor = (colors: ThemeColors) => {
  const map: Record<string, string> = {
    primary: colors.primary,
    "on-primary": colors.onPrimary,
    "primary-container": colors.primaryContainer,
    "on-primary-container": colors.onPrimaryContainer,
    secondary: colors.secondary,
    "on-secondary": colors.onSecondary,
    "secondary-container": colors.secondaryContainer,
    "on-secondary-container": colors.onSecondaryContainer,
    tertiary: colors.tertiary,
    "on-tertiary": colors.onTertiary,
    "tertiary-container": colors.tertiaryContainer,
    "on-tertiary-container": colors.onTertiaryContainer,
    "inverse-surface": colors.inverseSurface,
    "inverse-on-surface": colors.inverseOnSurface,
    background: colors.background,
    "on-background": colors.onBackground,
    surface: colors.surface,
    "on-surface": colors.onSurface,
    "surface-variant": colors.surfaceVariant,
    "on-surface-variant": colors.onSurfaceVariant,
    outline: colors.outline,
    "outline-variant": colors.outlineVariant,
    "elevation-0": colors.elevation.level0,
    "elevation-1": colors.elevation.level1,
    "elevation-2": colors.elevation.level2,
    "elevation-3": colors.elevation.level3,
    "elevation-4": colors.elevation.level4,
    "elevation-5": colors.elevation.level5,
  };
  const root = document.documentElement;
  for (const [name, value] of Object.entries(map)) {
    root.style.setProperty(`--${name}`, value);
  }
  root.style.setProperty("color-scheme", colors.background === "#000000" || colors.background === "#20243A" ? "dark" : "light");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", colors.background);
};

export function AppTheme({
  children,
  themeMode,
}: React.PropsWithChildren<{ themeMode: AppThemeMode }>) {
  const systemDark = useSystemDark();
  const oled = themeMode === "oled";
  const dark = oled || (themeMode === "system" ? systemDark : themeMode === "dark");
  const colors = useMemo(
    () => (oled ? oledColors : dark ? darkColors : lightColors),
    [dark, oled],
  );
  // Before the first paint: the boot splash is hidden in a layout effect, and
  // the theme tokens key on data-theme.
  useLayoutEffect(() => {
    varsFor(colors);
    document.documentElement.dataset.theme = oled ? "oled" : dark ? "dark" : "light";
  }, [colors, dark, oled]);
  return <ThemeColorsContext.Provider value={colors}>{children}</ThemeColorsContext.Provider>;
}

export const ThemeColorsContext = createContext<ThemeColors>(lightColors);
