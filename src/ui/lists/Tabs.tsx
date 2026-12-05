import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { useUiTheme } from "../theme/UiTheme";
import { hitSlopFor } from "../controls/buttonLook";
import { focusRing, layout, nativeTargetMin, radius, space, type } from "../tokens/webTokens";

// webapp/src/ui/Tabs.tsx and styles/lists.css: text tabs with the 4px accent
// line under the current label. `fit` sizes each tab to its label; `compact`
// is the phone sheet's feed line: label text at the top of its 44px target and
// the line 4px under the text. A plain row, never a scroll container, so a
// sheet can drag from it. A tap on the current tab calls onSelect too.
const TAB_HEIGHT = 48;
const LINE = 4;
const TAB_LABEL = { fontSize: 15, lineHeight: 20, fontWeight: "500" } as const;
const RING = { regular: { vertical: -10, horizontal: 10 }, compact: { top: 6, bottom: 12, horizontal: 8 } } as const;

export type TabItem<K extends string> = { key: K; label: string; accessibilityLabel?: string };

export function Tabs<K extends string>({
  tabs,
  current,
  label,
  onSelect,
  fit = false,
  compact = false,
  focusedKey,
}: {
  tabs: ReadonlyArray<TabItem<K>>;
  current: K | null;
  label: string;
  onSelect: (key: K) => void;
  fit?: boolean;
  compact?: boolean;
  focusedKey?: K;
}) {
  const { colors } = useUiTheme();
  const [focused, setFocused] = useState<K | null>(null);
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={{
        flexDirection: "row",
        borderBottomWidth: fit ? 0 : 1,
        borderBottomColor: colors.border,
      }}
    >
      {tabs.map((tab) => {
        const active = tab.key === current;
        const ringed = focused === tab.key || focusedKey === tab.key;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityLabel={tab.accessibilityLabel}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(tab.key)}
            hitSlop={fit ? hitSlopFor(0, layout.targetMin, nativeTargetMin) : undefined}
            onFocus={() => setFocused(tab.key)}
            onBlur={() => setFocused((value) => (value === tab.key ? null : value))}
            style={{
              // Shares the row, but a longer label ("Najpierw wydarzenia")
              // takes more of it instead of being cut (lists.css .tab).
              flexGrow: fit ? 0 : 1,
              flexShrink: fit ? 0 : 1,
              flexBasis: "auto",
              minHeight: fit ? layout.targetMin : TAB_HEIGHT,
              flexDirection: "row",
              justifyContent: "center",
              alignItems: compact ? "flex-start" : "stretch",
              paddingHorizontal: compact ? space[2] : fit ? space[3] : 0,
              paddingTop: compact ? space[2] : 0,
            }}
          >
            {({ pressed }) => (
              <View style={{ justifyContent: "center" }}>
                <Text
                  numberOfLines={1}
                  style={[
                    compact ? type.label : TAB_LABEL,
                    {
                      color: active || pressed ? colors.textPrimary : colors.textSecondary,
                      fontWeight: active ? (compact ? "800" : "700") : compact ? type.label.fontWeight : TAB_LABEL.fontWeight,
                    },
                  ]}
                >
                  {tab.label}
                </Text>
                {active ? (
                  <View
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      height: LINE,
                      bottom: compact ? -space[2] : 0,
                      borderRadius: radius.pill,
                      backgroundColor: colors.accent,
                    }}
                  />
                ) : null}
                {ringed ? (
                  <View
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      top: compact ? -RING.compact.top : -RING.regular.vertical,
                      bottom: compact ? -RING.compact.bottom : -RING.regular.vertical,
                      left: -(compact ? RING.compact.horizontal : RING.regular.horizontal),
                      right: -(compact ? RING.compact.horizontal : RING.regular.horizontal),
                      borderRadius: radius.sm,
                      borderWidth: focusRing.width,
                      borderColor: colors.focus,
                    }}
                  />
                ) : null}
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
