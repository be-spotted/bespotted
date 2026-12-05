import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";

import { useMotion } from "../motion/motion";
import { useUiTheme } from "../theme/UiTheme";
import { focusRing } from "../tokens/webTokens";

// A state shown without touching the control, for the dev gallery's
// screenshots of every state.
export type PreviewState = "pressed" | "focused";

const RING_OFFSET = 2;

export type PressLayerState = { opacity: SharedValue<number>; touched: boolean };

// Pressed is a layer that fades in under the content, so nothing changes size
// or moves. It mounts with the first press: a list has dozens of buttons and
// an animated view each would be most of what a row mounts. Focus (a keyboard or D-pad) draws the one ring around the shape.
export function usePressState(preview?: PreviewState) {
  const motion = useMotion();
  const pressed = useSharedValue(preview === "pressed" ? 1 : 0);
  const [focused, setFocused] = useState(false);
  const [touched, setTouched] = useState(preview === "pressed");
  const shownPreview = useRef(preview);
  useEffect(() => {
    if (shownPreview.current === preview) return;
    shownPreview.current = preview;
    if (preview === "pressed") setTouched(true);
    pressed.value = preview === "pressed" ? 1 : 0;
  }, [pressed, preview]);
  const layer: PressLayerState = { opacity: pressed, touched };
  return {
    layer,
    focused: focused || preview === "focused",
    handlers: {
      onPressIn: () => {
        setTouched(true);
        pressed.value = motion.timing(1);
      },
      onPressOut: () => {
        pressed.value = motion.timing(0);
      },
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
    },
  };
}

type PressLayerProps = { color: string; radius: number; press: PressLayerState };

export function PressLayer({ press, ...look }: PressLayerProps) {
  return press.touched ? <TouchedLayer opacity={press.opacity} {...look} /> : null;
}

function TouchedLayer({ color, radius, opacity }: { color: string; radius: number; opacity: SharedValue<number> }) {
  const layerStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: color, borderRadius: radius }, layerStyle]}
    />
  );
}

export function FocusRing({ visible, radius, inset = false }: { visible: boolean; radius: number; inset?: boolean }) {
  const { colors } = useUiTheme();
  if (!visible) return null;
  const outset = inset ? -RING_OFFSET : RING_OFFSET + focusRing.width;
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: -outset,
        bottom: -outset,
        left: -outset,
        right: -outset,
        borderRadius: Math.max(0, radius + outset),
        borderWidth: focusRing.width,
        borderColor: colors.focus,
      }}
    />
  );
}
