import React, { type ReactNode } from "react";
import { Text } from "react-native";

import { useUiTheme } from "../../ui/theme/UiTheme";

// The composer's small lines: md-body-small muted help and the inline error
// (--bs-text-caption in the danger colour).
const SMALL = { fontSize: 12, lineHeight: 16 } as const;
const ERROR = { fontSize: 13, lineHeight: 16 } as const;

export function ComposerNote({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "primary" }) {
  const { colors } = useUiTheme();
  return <Text style={[SMALL, { color: tone === "muted" ? colors.textSecondary : colors.textPrimary }]}>{children}</Text>;
}

export function ComposerError({ children }: { children: ReactNode }) {
  const { colors } = useUiTheme();
  return (
    <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[ERROR, { color: colors.danger }]}>
      {children}
    </Text>
  );
}
