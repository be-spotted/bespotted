import React from "react";
import { Text, View } from "react-native";

import { AnimatedPressable } from "../../../ui/controls/AnimatedPressable";
import { hitSlopFor } from "../../../ui/controls/buttonLook";
import { Icon, type IconName } from "../../../ui/controls/Icon";
import { FocusRing, PressLayer, usePressState } from "../../../ui/controls/pressState";
import { usePressScale, usePressScaleStyle, withPressScale } from "../../../ui/motion/usePressScale";
import { withAlpha } from "../../../ui/theme/themeName";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { layout, nativeTargetMin, space, type } from "../../../ui/tokens/webTokens";

// like: the heart, in the like colour when on. danger: delete. neutral: the
// rest, in the accent when on (a saved post).
export type PostActionTone = "neutral" | "like" | "danger";

// webapp/src/features/spots/actions/PostActionButton.tsx: the only two sizes.
// regular: posts (22px icon in a 40px circle, a 44px line). compact: replies
// (18px icon in a 28px circle on a 32px line). Both keep a 48dp target.
export type PostActionSize = "regular" | "compact";
export const ICON_SIZE: Record<PostActionSize, number> = { regular: 22, compact: 18 };
export const ACTION_CIRCLE: Record<PostActionSize, number> = { regular: 40, compact: 28 };
export const ACTION_LINE: Record<PostActionSize, number> = { regular: layout.targetMin, compact: 32 };
const PRESSED_TINT = 0.14;

export type PostActionButtonProps = {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone?: PostActionTone;
  size?: PostActionSize;
  active?: boolean;
  count?: number;
  // The "more" button: a screen reader hears whether its menu is open.
  menu?: { expanded: boolean };
  // Drawn in place of the icon while it plays (the heart's answer to a thanks).
  iconAnswer?: React.ReactNode;
};

export function usePostActionTint(tone: PostActionTone) {
  const { colors } = useUiTheme();
  return tone === "like" ? colors.like : tone === "danger" ? colors.danger : colors.accent;
}

// The one icon action of a post or a reply: tertiary until pressed or on.
export function PostActionButton({ icon, label, onPress, tone = "neutral", size = "regular", active = false, count = 0, menu, iconAnswer }: PostActionButtonProps) {
  const { colors } = useUiTheme();
  const press = usePressState();
  const scale = usePressScale();
  const scaleStyle = usePressScaleStyle(scale.scale);
  const tint = usePostActionTint(tone);
  const color = active || tone === "danger" ? tint : colors.textTertiary;
  const circle = ACTION_CIRCLE[size];
  const line = ACTION_LINE[size];
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `${label} (${count})` : label}
      accessibilityState={{ selected: active, expanded: menu?.expanded }}
      hitSlop={hitSlopFor(Math.max(circle, line), line, nativeTargetMin)}
      style={[{ minWidth: size === "regular" ? layout.targetMin : line, height: line, flexDirection: "row", alignItems: "center" }, scaleStyle]}
      {...withPressScale(press.handlers, scale.handlers, onPress)}
    >
      <View style={{ width: circle, height: circle, alignItems: "center", justifyContent: "center", marginHorizontal: size === "regular" ? 2 : 0 }}>
        <PressLayer color={withAlpha(tint, PRESSED_TINT)} radius={circle / 2} press={press.layer} />
        {iconAnswer ?? <Icon name={icon} size={ICON_SIZE[size]} color={color} />}
        <FocusRing visible={press.focused} radius={circle / 2} inset />
      </View>
      {count > 0 ? (
        <Text style={[size === "regular" ? type.body : type.caption, { color, marginLeft: -2, paddingRight: space[2] }]}>{count}</Text>
      ) : null}
    </AnimatedPressable>
  );
}
