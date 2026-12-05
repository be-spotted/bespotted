import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React from "react";

import { useUiTheme } from "../theme/UiTheme";

// The web draws the same Material Design Icons from @mdi/js paths; here they
// come from the font, by name ("arrow-left" is mdiArrowLeft).
export type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color?: string }) {
  const { colors } = useUiTheme();
  return (
    <MaterialCommunityIcons
      name={name}
      size={size}
      color={color ?? colors.textPrimary}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
