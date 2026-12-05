import { Marker } from "@maplibre/maplibre-react-native";
import React, { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import { useMotion } from "../../../ui/motion/motion";
import { pinLandMotion } from "../../../ui/tokens/pinLandMotion";
import { SPOT_PIN, SPOT_PIN_COLORS } from "../spotPin";
import { SPOT_PIN_SCALE } from "../spotPinFeatures";
import { OPEN_PIN_SCALE } from "./overlayHits";
import { usePinLanding } from "./usePinLanding";
import { PIN_HEIGHT, PIN_TIP_ORIGIN, PIN_WIDTH, PinDrawing } from "./PinDrawing";

// The view is larger than the pin so the open-size pin is not clipped, and
// leaves room above for the fall and around its tip for its wave.
const WAVE = pinLandMotion.ripple.sizePx * SPOT_PIN_SCALE;
const GROWN = (PIN_HEIGHT * (OPEN_PIN_SCALE - 1)) / 2 + 4;
const ROOM = Math.max(GROWN, WAVE / 2);
const ABOVE = Math.max(GROWN, pinLandMotion.dropPx + 4);
const TIP_TOP = SPOT_PIN.TIP * SPOT_PIN_SCALE;
const BELOW = Math.ceil(Math.max(0, WAVE / 2 - (PIN_HEIGHT - TIP_TOP)) + 2);

type SpotLandingMarkerProps = {
  language: AppLanguage;
  offset: [number, number];
  spot: SpotWithMetrics;
  // Counts up when a pin's face changes by time alone (usePinClock).
  clock: number;
};

// The pin of a post just published falls onto the map at the open pin's size
// (usePinLanding). Once it has landed the map draws the open pin itself
// (OpenSpotSource): a native view is a frame out of step with a moving map.
export function SpotLandingMarker({ clock, language, offset, spot }: SpotLandingMarkerProps) {
  const { reduced } = useMotion();
  const { alpha, fall, squashX, squashY, wave } = usePinLanding(spot.id, reduced);
  const now = useMemo(() => Date.now(), [spot, clock]);
  const pinStyle = useAnimatedStyle(() => ({
    opacity: alpha.value,
    transform: [
      { translateY: fall.value },
      { scaleX: OPEN_PIN_SCALE * squashX.value },
      { scaleY: OPEN_PIN_SCALE * squashY.value },
    ],
  }));
  const waveStyle = useAnimatedStyle(() => {
    const { opacity } = pinLandMotion.ripple;
    return {
      opacity: wave.value > 0 && wave.value < 1 ? opacity * (1 - wave.value) : 0,
      transform: [{ scale: 0.2 + 0.8 * wave.value }],
    };
  });
  const waveColor = spot.isMeetup ? SPOT_PIN_COLORS.meetup : SPOT_PIN_COLORS.post;
  const tip = (SPOT_PIN.HEIGHT - SPOT_PIN.TIP) * SPOT_PIN_SCALE;

  return (
    <Marker
      id="landing-spot-pin"
      lngLat={[spot.longitude, spot.latitude]}
      anchor="bottom"
      offset={[offset[0], offset[1] + tip + BELOW]}
      pointerEvents="none"
    >
      <View collapsable={false} style={styles.pinRoom}>
        <Animated.View pointerEvents="none" style={[styles.wave, { borderColor: waveColor }, waveStyle]} />
        <Animated.View style={[styles.pin, pinStyle]}>
          <PinDrawing spot={spot} now={now} language={language} />
        </Animated.View>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  pinRoom: {
    width: PIN_WIDTH + ROOM * 2,
    height: PIN_HEIGHT + ABOVE + BELOW,
    paddingBottom: BELOW,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  wave: {
    position: "absolute",
    left: (PIN_WIDTH + ROOM * 2 - WAVE) / 2,
    top: ABOVE + TIP_TOP - WAVE / 2,
    width: WAVE,
    height: WAVE,
    borderRadius: WAVE / 2,
    borderWidth: 2,
  },
  pin: {
    width: PIN_WIDTH,
    height: PIN_HEIGHT,
    transformOrigin: PIN_TIP_ORIGIN,
  },
});
