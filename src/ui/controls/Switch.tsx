import React, { useEffect } from "react";
import { Pressable } from "react-native";
import Animated, { interpolate, interpolateColor, useAnimatedStyle, useSharedValue } from "react-native-reanimated";

import { useMotion } from "../motion/motion";
import { useUiTheme } from "../theme/UiTheme";
import { nativeTargetMin, radius } from "../tokens/webTokens";
import { hitSlopFor } from "./buttonLook";
import { FocusRing, usePressState, type PreviewState } from "./pressState";

// webapp/src/styles/controls.css .md-switch: 52 by 32, a 16px thumb off that
// grows to 24px on, the accent track when on.
const TRACK = { width: 52, height: 32, border: 2 } as const;
// The thumb is always 24px at the "on" inset and scales down to 16px when
// off: both sizes share one centre, so only transforms animate. Absolute
// offsets start inside the track's border, as in the web's CSS.
const THUMB = { size: 24, inset: 2, offScale: 16 / 24, travel: 20 } as const;
const SWITCH_MS = 150;
const DISABLED_OPACITY = 0.5;

export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  previewState,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  previewState?: PreviewState;
}) {
  const { colors } = useUiTheme();
  const motion = useMotion();
  const press = usePressState(previewState);
  const on = useSharedValue(checked ? 1 : 0);
  useEffect(() => {
    on.value = motion.timing(checked ? 1 : 0, SWITCH_MS);
  }, [checked, motion, on]);

  const offTrack = colors.surface;
  const offBorder = colors.borderStrong;
  const onTrack = colors.accent;
  const offThumb = colors.textTertiary;
  const onThumb = colors.onAccent;
  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [offTrack, onTrack]),
    borderColor: interpolateColor(on.value, [0, 1], [offBorder, onTrack]),
  }));
  const thumb = useAnimatedStyle(() => ({
    transform: [
      { translateX: on.value * THUMB.travel },
      { scale: interpolate(on.value, [0, 1], [THUMB.offScale, 1]) },
    ],
    backgroundColor: interpolateColor(on.value, [0, 1], [offThumb, onThumb]),
  }));

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      hitSlop={hitSlopFor(TRACK.width, TRACK.height, nativeTargetMin)}
      onFocus={press.handlers.onFocus}
      onBlur={press.handlers.onBlur}
      style={{ opacity: disabled ? DISABLED_OPACITY : 1 }}
    >
      <Animated.View
        style={[
          { width: TRACK.width, height: TRACK.height, borderRadius: radius.pill, borderWidth: TRACK.border },
          track,
        ]}
      >
        <Animated.View
          style={[
            {
              position: "absolute",
              top: THUMB.inset,
              left: THUMB.inset,
              width: THUMB.size,
              height: THUMB.size,
              borderRadius: radius.pill,
            },
            thumb,
          ]}
        />
      </Animated.View>
      <FocusRing visible={press.focused} radius={radius.pill} />
    </Pressable>
  );
}
