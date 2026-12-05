import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";

import type { AppLanguage } from "../../../app/types";
import { MAP_CONTROL_LOCALE } from "../../../i18n/mapControlLocale";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { mapControlColors } from "../../../ui/tokens/fixedColors";
import { radius } from "../../../ui/tokens/webTokens";
import { COMPASS_SIZE, type CompassPlace } from "./mapControls";

// The needle in maplibre's 29px icon: two 8px triangles 2px apart.
const NEEDLE = 8;
const NEEDLE_GAP = 2;
const HIT = (48 - COMPASS_SIZE) / 2;

type MapCompassProps = {
  bearing: SharedValue<number>;
  language: AppLanguage;
  place: CompassPlace;
  topInset: number;
  onPress: () => void;
};

// Always there, as on the web: the needle turns with the map and a tap puts
// north back at the top.
export function MapCompass({ bearing, language, place, topInset, onPress }: MapCompassProps) {
  const { colors, dark } = useUiTheme();
  const tone = dark ? "dark" : "light";
  const needleStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${-bearing.value}deg` }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={MAP_CONTROL_LOCALE[language]["NavigationControl.ResetBearing"]}
      hitSlop={HIT}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { top: topInset + place.top, right: place.right, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceHover : colors.glass },
      ]}
    >
      <Animated.View style={[styles.needle, needleStyle]}>
        <View style={[styles.half, { borderBottomWidth: NEEDLE, borderBottomColor: mapControlColors.needle[tone] }]} />
        <View style={[styles.half, { borderTopWidth: NEEDLE, borderTopColor: mapControlColors.needleSouth[tone] }]} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    width: COMPASS_SIZE,
    height: COMPASS_SIZE,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  needle: { alignItems: "center", gap: NEEDLE_GAP },
  half: {
    width: 0,
    height: 0,
    borderLeftWidth: NEEDLE / 2,
    borderRightWidth: NEEDLE / 2,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
  },
});
