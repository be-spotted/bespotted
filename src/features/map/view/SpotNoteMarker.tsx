import { Marker } from "@maplibre/maplibre-react-native";
import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

import { mapColors, mapNoteShadow, shadowCss } from "../../../ui/tokens/webTokens";
import { SPOT_PIN } from "../spotPin";
import { SPOT_NOTE_MAX_WIDTH } from "../spotNotePlacement";
import { SPOT_PIN_SCALE } from "../spotPinFeatures";

const FADE_IN_MS = 360;
const FADE_OUT_MS = 240;
const STAGGER_MS = 60;
const LIFT = -(SPOT_PIN.MIDDLE + SPOT_PIN.DISK + 7) * SPOT_PIN_SCALE;

type SpotNoteMarkerProps = {
  coordinate: [number, number];
  hidden: boolean;
  id: string;
  offset: [number, number];
  onPress: () => void;
  rank: number;
  shiftX: number;
  title: string;
};

const ACTIVATE = [{ name: "activate" as const }];

// A light note above a pin. Notes rest while the map moves. It takes no
// touch: a tap on it is found from the map's tap (overlayHits.ts), so a pan
// that starts on a note moves the map and never opens the post.
export function SpotNoteMarker({ coordinate, hidden, id, offset, onPress, rank, shiftX, title }: SpotNoteMarkerProps) {
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(shown, {
      toValue: hidden ? 0 : 1,
      delay: hidden ? 0 : rank * STAGGER_MS,
      duration: hidden ? FADE_OUT_MS : FADE_IN_MS,
      easing: Easing.bezier(0.2, 0, 0, 1),
      useNativeDriver: true,
    }).start();
  }, [hidden, rank, shown]);
  return (
    <Marker
      id={`spot-note-${id}`}
      lngLat={coordinate}
      anchor="bottom"
      offset={[offset[0] + shiftX, offset[1] + LIFT]}
      pointerEvents="none"
    >
      <Animated.View
        collapsable={false}
        style={[styles.root, { opacity: shown }]}
        accessible={!hidden}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityActions={ACTIVATE}
        onAccessibilityAction={onPress}
      >
        <View style={styles.body}>
          <Text numberOfLines={1} style={styles.text}>
            {title}
          </Text>
        </View>
        <View style={[styles.tail, { transform: [{ translateX: -shiftX }] }]} />
      </Animated.View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center" },
  body: {
    maxWidth: SPOT_NOTE_MAX_WIDTH,
    height: 26,
    paddingHorizontal: 12,
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: mapColors.mapCard,
    boxShadow: shadowCss(mapNoteShadow),
  },
  text: { color: mapColors.onMapCard, fontSize: 13, fontWeight: "500", includeFontPadding: false },
  tail: {
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderTopWidth: 4,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: mapColors.mapCard,
  },
});
