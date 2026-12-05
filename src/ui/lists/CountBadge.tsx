import React from "react";
import { Text, View } from "react-native";

import { useUiTheme } from "../theme/UiTheme";
import { radius } from "../tokens/webTokens";
import { badgeText, showsBadge } from "./labels";

// webapp/src/ui/CountBadge.tsx: 18px tall, at least as wide, 11px bold digits
// on the accent, a 2px ring in the colour of the surface under it. Hidden from
// screen readers: the control it marks says the count in its own name.
const BADGE = { size: 18, ring: 2, paddingHorizontal: 3, corner: -4 } as const;

export function CountBadge({ count, ring, onCorner = false }: { count: number; ring?: string; onCorner?: boolean }) {
  const { colors } = useUiTheme();
  if (!showsBadge(count)) return null;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[
        {
          minWidth: BADGE.size,
          height: BADGE.size,
          paddingHorizontal: BADGE.paddingHorizontal,
          borderWidth: BADGE.ring,
          borderColor: ring ?? colors.canvas,
          borderRadius: radius.pill,
          backgroundColor: colors.accent,
          alignItems: "center",
          justifyContent: "center",
          alignSelf: "flex-start",
        },
        onCorner ? { position: "absolute", top: BADGE.corner, right: BADGE.corner, zIndex: 1 } : null,
      ]}
    >
      <Text
        allowFontScaling={false}
        style={{
          color: colors.onAccent,
          fontSize: 11,
          lineHeight: 12,
          fontWeight: "700",
          fontVariant: ["tabular-nums"],
          includeFontPadding: false,
        }}
      >
        {badgeText(count)}
      </Text>
    </View>
  );
}
