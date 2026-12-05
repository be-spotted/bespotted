import React from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";

import { usePressScale, usePressScaleStyle, withPressScale } from "../motion/usePressScale";
import { useUiTheme } from "../theme/UiTheme";
import { nativeTargetMin, radius, space, type } from "../tokens/webTokens";
import { AnimatedPressable } from "./AnimatedPressable";
import { BUTTON_SIZES, buttonLook, hitSlopFor, type ButtonMode, type ButtonSize } from "./buttonLook";
import { Icon, type IconName } from "./Icon";
import { FocusRing, PressLayer, usePressState, type PreviewState } from "./pressState";
import { Spinner } from "./Spinner";

export type ButtonProps = {
  label: string;
  onPress?: () => void;
  mode?: ButtonMode;
  size?: ButtonSize;
  icon?: IconName;
  iconAfter?: boolean;
  // Draws only the icon, 20px, in a 44px circle; the label stays its name
  // (spotDetail.css .reply-send on a phone).
  iconOnly?: boolean;
  loading?: boolean;
  disabled?: boolean;
  danger?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  stretch?: boolean;
  style?: StyleProp<ViewStyle>;
  previewState?: PreviewState;
};

const ICON_SIZE = 18;
const ICON_ONLY = { box: 44, icon: 20 } as const;

// webapp/src/ui/controls.tsx Button: a pill, the 600 button label, one filled
// primary per view. Loading keeps the look, swaps the icon for the spinner and
// takes no second press.
export function Button({
  label,
  onPress,
  mode = "text",
  size = "regular",
  icon,
  iconAfter = false,
  iconOnly = false,
  loading = false,
  disabled = false,
  danger = false,
  accessibilityLabel,
  accessibilityHint,
  stretch = false,
  style,
  previewState,
}: ButtonProps) {
  const { colors } = useUiTheme();
  const look = buttonLook(colors, { mode, danger, disabled, loading });
  const { minHeight, paddingHorizontal } = BUTTON_SIZES[size];
  const press = usePressState(previewState);
  const scale = usePressScale();
  const scaleStyle = usePressScaleStyle(scale.scale);
  const iconSize = iconOnly ? ICON_ONLY.icon : ICON_SIZE;
  const iconNode = loading ? (
    <Spinner size={iconSize} color={look.text} />
  ) : icon ? (
    <Icon name={icon} size={iconSize} color={look.text} />
  ) : null;
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      hitSlop={hitSlopFor(0, minHeight, nativeTargetMin)}
      style={[
        {
          minHeight,
          paddingHorizontal,
          borderRadius: radius.pill,
          backgroundColor: look.background,
          borderWidth: look.border ? 1 : 0,
          borderColor: look.border ?? "transparent",
          alignSelf: stretch ? "stretch" : "flex-start",
          flexShrink: iconOnly ? 0 : 1,
          maxWidth: "100%",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
        },
        iconOnly ? { width: ICON_ONLY.box, height: ICON_ONLY.box, minHeight: ICON_ONLY.box, paddingHorizontal: 0 } : null,
        style,
        scaleStyle,
      ]}
      {...withPressScale(press.handlers, scale.handlers, onPress)}
    >
      <PressLayer color={look.pressedLayer} radius={radius.pill} press={press.layer} />
      <View style={{ flexDirection: iconAfter ? "row-reverse" : "row", alignItems: "center", gap: space[2], flexShrink: 1, minWidth: 0 }}>
        {iconNode}
        {iconOnly ? null : (
          <Text numberOfLines={1} style={[type.button, { color: look.text, flexShrink: 1 }]}>
            {label}
          </Text>
        )}
      </View>
      <FocusRing visible={press.focused} radius={radius.pill} />
    </AnimatedPressable>
  );
}
