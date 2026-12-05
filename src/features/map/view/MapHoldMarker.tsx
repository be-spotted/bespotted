import React from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";

import { useUiTheme } from "../../../ui/theme/UiTheme";
import { HOLD_RING, holdRingTurns } from "./holdRing";
import { MapPin } from "./MapPin";

export type MapHoldValues = {
  // The finger's point on the map, in dp.
  x: SharedValue<number>;
  y: SharedValue<number>;
  // The pin's size (0 to 1) and its answer at the end of the hold.
  grow: SharedValue<number>;
  settle: SharedValue<number>;
  // How far the ring has closed, and whether it shows.
  ring: SharedValue<number>;
  ringShown: SharedValue<number>;
};

// Wide enough for the pin and its shadow; the pin stands in its middle.
const PIN_ROOM = 80;
const HALF = HOLD_RING.diameter / 2;

// The new post's pin growing under a finger held on the map, with its foot on
// the place, and the ring closing around the finger (webapp useMapHold.ts).
// It stands over the map in screen points: the map cannot move under a held
// finger, and the composer's own pin takes its place.
export function MapHoldMarker({ values }: { values: MapHoldValues }) {
  const { colors } = useUiTheme();
  const { x, y, grow, settle, ring, ringShown } = values;
  const at = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));
  const pin = useAnimatedStyle(() => ({ opacity: grow.value > 0 ? 1 : 0, transform: [{ scale: grow.value * settle.value }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: ringShown.value }));
  const right = useAnimatedStyle(() => ({ transform: [{ rotate: `${holdRingTurns(ring.value).right}deg` }] }));
  const left = useAnimatedStyle(() => ({ transform: [{ rotate: `${holdRingTurns(ring.value).left}deg` }] }));
  const arc = { borderBottomColor: colors.accent, borderLeftColor: colors.accent };
  return (
    <Animated.View pointerEvents="none" style={[styles.anchor, at]}>
      <Animated.View style={[styles.ring, ringStyle]}>
        <View style={[styles.circle, { borderColor: colors.borderStrong }]} />
        <View style={[styles.half, styles.rightHalf]}>
          <Animated.View style={[styles.circle, styles.arc, styles.rightArc, arc, right]} />
        </View>
        <View style={[styles.half, styles.leftHalf]}>
          <Animated.View style={[styles.circle, styles.arc, styles.leftArc, arc, left]} />
        </View>
      </Animated.View>
      <Animated.View style={[styles.pin, pin]}>
        <MapPin />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: "absolute", left: 0, top: 0, width: 0, height: 0 },
  ring: {
    position: "absolute",
    left: -HALF,
    top: -HALF,
    width: HOLD_RING.diameter,
    height: HOLD_RING.diameter,
  },
  circle: {
    position: "absolute",
    left: 0,
    top: 0,
    width: HOLD_RING.diameter,
    height: HOLD_RING.diameter,
    borderRadius: HALF,
    borderWidth: HOLD_RING.line,
  },
  arc: { borderTopColor: "transparent", borderRightColor: "transparent" },
  half: { position: "absolute", top: 0, width: HALF, height: HOLD_RING.diameter, overflow: "hidden" },
  rightHalf: { left: HALF },
  leftHalf: { left: 0 },
  rightArc: { left: -HALF },
  leftArc: { left: 0 },
  pin: {
    position: "absolute",
    left: -PIN_ROOM / 2,
    bottom: 0,
    width: PIN_ROOM,
    alignItems: "center",
    transformOrigin: "50% 100%",
  },
});
