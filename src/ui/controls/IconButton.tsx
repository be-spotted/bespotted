import React from "react";
import type { StyleProp, ViewStyle } from "react-native";

import { usePressScale, usePressScaleStyle, withPressScale } from "../motion/usePressScale";
import { useUiTheme } from "../theme/UiTheme";
import { layout, nativeTargetMin } from "../tokens/webTokens";
import { AnimatedPressable } from "./AnimatedPressable";
import { hitSlopFor } from "./buttonLook";
import { Icon, type IconName } from "./Icon";
import { FocusRing, PressLayer, usePressState, type PreviewState } from "./pressState";
import { Spinner } from "./Spinner";

export type IconButtonTone = "default" | "primary" | "variant" | "tertiary" | "error";

const DISABLED_OPACITY = 0.5;

// webapp/src/ui/controls.tsx IconButton: a 44px round, borderless button with
// the hover surface when pressed. The label is required: an icon alone has no
// name for a screen reader.
export function IconButton({
  icon,
  label,
  onPress,
  size = 24,
  disabled = false,
  loading = false,
  pressed,
  tone = "default",
  menu,
  style,
  previewState,
  box = layout.targetMin,
}: {
  icon: IconName;
  label: string;
  onPress?: () => void;
  size?: number;
  disabled?: boolean;
  loading?: boolean;
  pressed?: boolean;
  tone?: IconButtonTone;
  menu?: { expanded: boolean };
  style?: StyleProp<ViewStyle>;
  previewState?: PreviewState;
  // A smaller round, as the feedback note's close (moderation.css 36px); its
  // touch area still reaches the native minimum.
  box?: number;
}) {
  const { colors } = useUiTheme();
  const press = usePressState(previewState);
  const scale = usePressScale();
  const scaleStyle = usePressScaleStyle(scale.scale);
  const color =
    tone === "primary" ? colors.accent
    : tone === "variant" ? colors.textSecondary
    : tone === "tertiary" ? colors.textTertiary
    : tone === "error" ? colors.danger
    : colors.textPrimary;
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{
        disabled: disabled || loading,
        busy: loading,
        selected: pressed,
        expanded: menu?.expanded,
      }}
      disabled={disabled || loading}
      hitSlop={hitSlopFor(box, box, nativeTargetMin)}
      style={[
        {
          width: box,
          height: box,
          borderRadius: box / 2,
          alignItems: "center",
          justifyContent: "center",
          opacity: disabled ? DISABLED_OPACITY : 1,
        },
        style,
        scaleStyle,
      ]}
      {...withPressScale(press.handlers, scale.handlers, onPress)}
    >
      <PressLayer color={colors.surfaceHover} radius={box / 2} press={press.layer} />
      {loading ? <Spinner size={20} color={color} /> : <Icon name={icon} size={size} color={color} />}
      <FocusRing visible={press.focused} radius={box / 2} />
    </AnimatedPressable>
  );
}
