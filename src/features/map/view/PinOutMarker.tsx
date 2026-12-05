import { Marker } from "@maplibre/maplibre-react-native";
import React, { useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import { pinOutMotion } from "../../../ui/tokens/pinOutMotion";
import { pinOutFrame } from "../pinExpiry";
import { SPOT_PIN } from "../spotPin";
import { SPOT_PIN_SCALE } from "../spotPinFeatures";
import { PIN_HEIGHT, PIN_TIP_ORIGIN, PIN_WIDTH, PinDrawing } from "./PinDrawing";

// The map takes a few frames to drop a pin from its layers once told: the
// copy waits that long over it before it sinks, so the two are never seen
// apart.
export const PIN_OUT_HANDOVER_MS = 120;
const ROOM = 4;

type PinOutMarkerProps = {
  spot: SpotWithMetrics;
  language: AppLanguage;
  // The pin's fan-out offset and how dim the map draws it, as the layers do.
  offset: readonly [number, number];
  opacity: number;
  // Drawn as its letter by the layers (pinDepth.ts).
  letter: boolean;
  // The copy is on screen: the map may drop its own pin.
  onShown: (id: string) => void;
  onGone: (id: string) => void;
};

// A pin whose post just ended, seen going out (webapp playPinOut.ts): a copy of
// the map's pin as a view over it, which draws in a little and sinks into its
// tip on the UI thread (pinOutFrame), then goes.
export function PinOutMarker({ language, letter, offset, onGone, onShown, opacity, spot }: PinOutMarkerProps) {
  const out = useSharedValue(0);
  const now = useMemo(() => Date.now(), []);
  const started = useRef(false);
  const style = useAnimatedStyle(() => {
    const frame = pinOutFrame(out.value);
    return { opacity: opacity * frame.alpha, transform: [{ scaleX: frame.scale[0] }, { scaleY: frame.scale[1] }] };
  });
  const tip = (SPOT_PIN.HEIGHT - SPOT_PIN.TIP) * SPOT_PIN_SCALE;
  return (
    <Marker
      id={`pin-out-${spot.id}`}
      lngLat={[spot.longitude, spot.latitude]}
      anchor="bottom"
      offset={[offset[0], offset[1] + tip + ROOM]}
      pointerEvents="none"
    >
      <View
        collapsable={false}
        style={styles.room}
        onLayout={() => {
          if (started.current) return;
          started.current = true;
          onShown(spot.id);
          const id = spot.id;
          out.value = withDelay(
            PIN_OUT_HANDOVER_MS,
            withTiming(1, { duration: pinOutMotion.ms, easing: Easing.linear }, (finished) => {
              if (finished) runOnJS(onGone)(id);
            }),
          );
        }}
      >
        <Animated.View style={[styles.pin, style]}>
          <PinDrawing spot={spot} now={now} language={language} letter={letter} />
        </Animated.View>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  room: { width: PIN_WIDTH + ROOM * 2, height: PIN_HEIGHT + ROOM * 2, alignItems: "center", justifyContent: "center" },
  pin: { width: PIN_WIDTH, height: PIN_HEIGHT, transformOrigin: PIN_TIP_ORIGIN },
});
