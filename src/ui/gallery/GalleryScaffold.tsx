import React from "react";
import { Text, View } from "react-native";

import { useUiTheme } from "../theme/UiTheme";
import { space, type } from "../tokens/webTokens";

export function GallerySection({ title, children }: React.PropsWithChildren<{ title: string }>) {
  const { colors } = useUiTheme();
  return (
    <View style={{ paddingVertical: space[4], borderBottomWidth: 1, borderBottomColor: colors.border, gap: space[3] }}>
      <Text accessibilityRole="header" style={[type.section, { color: colors.textPrimary, paddingHorizontal: space[4] }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

// One labelled row of states, wrapping like the web's chip row.
export function GalleryRow({ label, children }: React.PropsWithChildren<{ label?: string }>) {
  const { colors } = useUiTheme();
  return (
    <View style={{ paddingHorizontal: space[4], gap: space[2] }}>
      {label ? <Text style={[type.caption, { color: colors.textTertiary }]}>{label}</Text> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[3] }}>{children}</View>
    </View>
  );
}
