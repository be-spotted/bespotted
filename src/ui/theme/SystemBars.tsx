import React from "react";
import { StatusBar } from "react-native";

import { useUiTheme } from "./UiTheme";

// The status bar in the app's theme. Release builds turn edge-to-edge off, so
// below Android 15 the bar is an opaque band the app has to paint; with
// edge-to-edge Android ignores the colour and only the icon style applies.
export function SystemBars() {
  const { colors, dark } = useUiTheme();
  return <StatusBar barStyle={dark ? "light-content" : "dark-content"} backgroundColor={colors.canvas} />;
}
