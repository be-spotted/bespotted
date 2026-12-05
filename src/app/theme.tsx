import React from "react";

import { SystemBars } from "../ui/theme/SystemBars";
import { UiThemeProvider } from "../ui/theme/UiTheme";
import { SystemNavigationBar } from "./SystemNavigationBar";
import type { AppThemeMode } from "./types";

export const ThemeModeContext = React.createContext<{
  themeMode: AppThemeMode;
  setThemeMode: (mode: AppThemeMode) => void;
}>({
  themeMode: "system",
  setThemeMode: () => {},
});

// One theme for every screen: overlays render inside the map screen's tree,
// so a theme change reaches them at once.
export function AppTheme({
  children,
  themeMode,
}: React.PropsWithChildren<{ themeMode: AppThemeMode }>) {
  return (
    <UiThemeProvider themeMode={themeMode}>
      <SystemBars />
      <SystemNavigationBar themeMode={themeMode} />
      {children}
    </UiThemeProvider>
  );
}
