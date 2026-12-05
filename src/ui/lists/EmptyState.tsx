import React from "react";
import { Text, View } from "react-native";

import { Button } from "../controls/Button";
import { Icon, type IconName } from "../controls/Icon";
import { useUiTheme } from "../theme/UiTheme";
import { space, type } from "../tokens/webTokens";

// webapp/src/ui/EmptyState.tsx: an optional icon, one title line, one short
// hint and at most one outlined pill action, left aligned at the content
// inset (lists.css .empty-state); `error` for a failed load with its retry,
// announced to screen readers. `inline` places it in the phone's card row
// (webapp/src/styles/feedCarousel.css, .feed-frame.map-state .feed-empty).
const TEXT_MAX_WIDTH = 380;
const INLINE_PADDING = { x: 22, bottom: 10 } as const;

export function EmptyState({
  title,
  hint,
  icon,
  action,
  error = false,
  inline = false,
}: {
  title: string;
  hint?: string;
  icon?: IconName;
  action?: { label: string; onPress: () => void };
  error?: boolean;
  inline?: boolean;
}) {
  const { colors } = useUiTheme();
  return (
    <View
      accessibilityRole={error ? "alert" : undefined}
      accessibilityLiveRegion={error ? "assertive" : undefined}
      style={[
        { alignItems: "flex-start", gap: space[3] },
        inline
          ? { flex: 1, paddingHorizontal: INLINE_PADDING.x, paddingBottom: INLINE_PADDING.bottom }
          : { paddingVertical: space[5], paddingHorizontal: space[4] },
      ]}
    >
      {icon ? <Icon name={icon} size={28} color={colors.textTertiary} /> : null}
      <View style={{ gap: space[1], maxWidth: TEXT_MAX_WIDTH }}>
        <Text style={[type.body, { color: colors.textPrimary }]}>{title}</Text>
        {hint ? <Text style={[type.caption, { color: colors.textSecondary }]}>{hint}</Text> : null}
      </View>
      {action ? <Button mode="outlined" size="pill" label={action.label} onPress={action.onPress} /> : null}
    </View>
  );
}
