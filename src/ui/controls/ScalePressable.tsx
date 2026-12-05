import React from "react";
import type { GestureResponderEvent, PressableProps, StyleProp, View, ViewStyle } from "react-native";

import { usePressScale, usePressScaleStyle, withPressScale } from "../motion/usePressScale";
import { AnimatedPressable } from "./AnimatedPressable";

type ScalePressableProps = Omit<PressableProps, "style" | "onPress" | "onPressIn" | "onPressOut" | "onTouchStart" | "onTouchMove"> & {
  ref?: React.Ref<View>;
  style: StyleProp<ViewStyle>;
  onPress: (event: GestureResponderEvent) => void;
};

// A control that reads as an object and has no look of its own for the press
// (a round map button, a top bar button): it gives way under the finger on
// the UI thread (usePressScale), with no render.
export function ScalePressable({ style, onPress, ...rest }: ScalePressableProps) {
  const scale = usePressScale();
  const look = usePressScaleStyle(scale.scale);
  return <AnimatedPressable {...rest} style={[style, look]} {...withPressScale({}, scale.handlers, onPress)} />;
}
