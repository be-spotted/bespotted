import React from "react";
import { Pressable, View } from "react-native";

import { useUiTheme } from "../../../ui/theme/UiTheme";
import { nativeTargetMin, radius } from "../../../ui/tokens/webTokens";
import type { SwatchLook } from "./swatchLooks";

// settings.css .settings-swatches: 30px dots (a 46px wide thumb for a map),
// 14px apart, a 1px border, and on the selected one a plain 2px ring in the
// text colour clear of it by 2px, never the accent.
const DOT = 30;
const THUMB_WIDTH = 46;
const GAP = 14;
const RING_GAP = 2;
const RING = 2;
// Neighbours' touch areas meet without overlapping, and reach the native
// minimum in height.
const SLOP = { top: (nativeTargetMin - DOT) / 2, bottom: (nativeTargetMin - DOT) / 2, left: GAP / 2, right: GAP / 2 };

export type SwatchOption<T extends string> = { id: T; label: string; look: SwatchLook; thumb?: boolean };

// webapp/src/features/settings/SettingsPreferences.tsx Swatches: a setting
// that shows itself. Each choice is a small picture of what it gives; the
// row's second line names the current one.
export function SettingsSwatches<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<SwatchOption<T>>;
  onChange: (id: T) => void;
}) {
  const { colors } = useUiTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", alignItems: "center", gap: GAP }}>
      {options.map((option) => {
        const checked = option.id === value;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked }}
            hitSlop={SLOP}
            onPress={() => onChange(option.id)}
            style={{
              width: option.thumb ? THUMB_WIDTH : DOT,
              height: DOT,
              borderRadius: option.thumb ? radius.sm : DOT / 2,
              borderWidth: 1,
              borderColor: colors.borderStrong,
              backgroundColor: option.look.backgroundColor,
              experimental_backgroundImage: option.look.backgroundImage,
              boxShadow: checked ? `0 0 0 ${RING_GAP}px ${colors.canvas}, 0 0 0 ${RING_GAP + RING}px ${colors.textPrimary}` : undefined,
            }}
          />
        );
      })}
    </View>
  );
}
