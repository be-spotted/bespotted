import React from "react";
import { Pressable, Text, View } from "react-native";

import { hitSlopFor } from "../../../ui/controls/buttonLook";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { focusRing, layout, nativeTargetMin, radius, type } from "../../../ui/tokens/webTokens";

// webapp/src/features/settings/SettingsRows.tsx Segmented and the .segmented
// rules in styles/settings.css: options sized to their labels, one line each,
// the current one filled with the accent. A radio group for assistive tech.
const GAP = 2;
const SEGMENT_PADDING = 10;
const RING_OFFSET = 1 + focusRing.width;
const SEGMENT_SLOP = hitSlopFor(0, layout.targetMin + GAP * 2, nativeTargetMin);

export function Segmented<T extends string>({
  label,
  value,
  options,
  disabled = false,
  onChange,
}: {
  label: string;
  value: T | null;
  options: ReadonlyArray<{ id: T; label: string }>;
  disabled?: boolean;
  onChange: (id: T) => void;
}) {
  const { colors } = useUiTheme();
  const [focused, setFocused] = React.useState<T | null>(null);
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{
        flexDirection: "row",
        alignSelf: "flex-start",
        maxWidth: "100%",
        gap: GAP,
        padding: GAP,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      {options.map((option) => {
        const active = option.id === value;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: active, disabled }}
            disabled={disabled}
            hitSlop={SEGMENT_SLOP}
            onPress={() => onChange(option.id)}
            onFocus={() => setFocused(option.id)}
            onBlur={() => setFocused((current) => (current === option.id ? null : current))}
            style={({ pressed }) => ({
              flexShrink: 1,
              minWidth: 0,
              minHeight: layout.targetMin,
              paddingHorizontal: SEGMENT_PADDING,
              justifyContent: "center",
              borderRadius: radius.sm,
              backgroundColor: active ? colors.accent : pressed ? colors.surfaceHover : "transparent",
            })}
          >
            {({ pressed }) => (
              <>
                <Text
                  numberOfLines={1}
                  style={[
                    type.label,
                    { color: active ? colors.onAccent : pressed ? colors.textPrimary : colors.textSecondary },
                  ]}
                >
                  {option.label}
                </Text>
                {focused === option.id ? (
                  <View
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      top: -RING_OFFSET,
                      bottom: -RING_OFFSET,
                      left: -RING_OFFSET,
                      right: -RING_OFFSET,
                      borderRadius: radius.sm + RING_OFFSET,
                      borderWidth: focusRing.width,
                      borderColor: colors.focus,
                    }}
                  />
                ) : null}
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
