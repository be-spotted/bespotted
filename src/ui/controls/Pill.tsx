import React from "react";
import { Text, View } from "react-native";

import { usePressScale, usePressScaleStyle, withPressScale } from "../motion/usePressScale";
import { useUiTheme } from "../theme/UiTheme";
import { nativeTargetMin, radius, type } from "../tokens/webTokens";
import { AnimatedPressable } from "./AnimatedPressable";
import { hitSlopFor } from "./buttonLook";
import { Icon, type IconName } from "./Icon";
import { FocusRing, PressLayer, usePressState, type PreviewState } from "./pressState";

// The chip anatomy of docs/UI_GUIDELINES.md "Chips, tabs and badges"
// (webapp .option-chip, and .map-pill on the map's dark glass): a pill with a
// label and an optional leading icon. Off is the outline, on is the accent
// fill. A chip that does not apply now stays in place at 40% with its reason.
const PILL = { height: 36, paddingHorizontal: 14, iconSize: 18, iconGap: 6 } as const;
const MAP_LABEL = { ...type.label, fontSize: 14 } as const;
// base.css .md-label-medium, the feedback note's kind chips.
const SMALL_LABEL = { fontSize: 12, lineHeight: 16, fontWeight: "500" } as const;
const INERT_OPACITY = 0.4;

export function Pill({
  label,
  selected = false,
  onPress,
  icon,
  surface = "panel",
  inertReason,
  accessibilityLabel,
  previewState,
  small = false,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  surface?: "panel" | "map";
  inertReason?: string;
  accessibilityLabel?: string;
  previewState?: PreviewState;
  small?: boolean;
}) {
  const { colors } = useUiTheme();
  const press = usePressState(previewState);
  const scale = usePressScale();
  const scaleStyle = usePressScaleStyle(scale.scale);
  const inert = inertReason !== undefined;
  const text = selected ? colors.onAccent : colors.textPrimary;
  const background = selected ? colors.accent : surface === "map" ? colors.glass : "transparent";
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={inertReason}
      accessibilityState={{ selected, disabled: inert }}
      disabled={inert}
      hitSlop={hitSlopFor(0, PILL.height, nativeTargetMin)}
      style={[
        {
          height: PILL.height,
          paddingHorizontal: PILL.paddingHorizontal,
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: selected ? colors.accent : colors.borderStrong,
          backgroundColor: background,
          flexDirection: "row",
          alignItems: "center",
          alignSelf: "flex-start",
          opacity: inert ? INERT_OPACITY : 1,
        },
        scaleStyle,
      ]}
      {...withPressScale(press.handlers, scale.handlers, onPress)}
    >
      {selected ? null : <PressLayer color={colors.surfaceHover} radius={radius.pill} press={press.layer} />}
      <View style={{ flexDirection: "row", alignItems: "center", gap: PILL.iconGap }}>
        {icon ? <Icon name={icon} size={PILL.iconSize} color={text} /> : null}
        <Text numberOfLines={1} style={[surface === "map" ? MAP_LABEL : small ? SMALL_LABEL : type.body, { color: text }]}>
          {label}
        </Text>
      </View>
      <FocusRing visible={press.focused} radius={radius.pill} />
    </AnimatedPressable>
  );
}
