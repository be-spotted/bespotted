import React, { createContext, useContext, useMemo } from "react";
import { useColorScheme } from "react-native";

import type { AppThemeMode } from "../../app/types";
import { DEFAULT_THEME_MODE } from "../../lib/configConstants";
import { colors, type ColorRoles, type UiThemeName } from "../tokens/webTokens";
import { themeNameFor } from "./themeName";

export type UiTheme = {
  name: UiThemeName;
  colors: ColorRoles;
  dark: boolean;
};

const themeFor = (name: UiThemeName): UiTheme => ({ name, colors: colors[name], dark: name !== "light" });

const UiThemeContext = createContext<UiTheme>(themeFor(themeNameFor(DEFAULT_THEME_MODE, true)));

// Follows the app's theme preference. `name` forces one theme for a subtree
// (the dev gallery shows OLED and light side by side).
export function UiThemeProvider({
  themeMode,
  name,
  children,
}: React.PropsWithChildren<{ themeMode?: AppThemeMode; name?: UiThemeName }>) {
  const systemDark = useColorScheme() !== "light";
  const resolved = name ?? themeNameFor(themeMode ?? DEFAULT_THEME_MODE, systemDark);
  const theme = useMemo(() => themeFor(resolved), [resolved]);
  return <UiThemeContext.Provider value={theme}>{children}</UiThemeContext.Provider>;
}

export const useUiTheme = () => useContext(UiThemeContext);
