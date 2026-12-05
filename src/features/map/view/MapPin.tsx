import React from "react";
import { StyleSheet, View } from "react-native";

import { Icon } from "../../../ui/controls/Icon";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { elevation } from "../../../ui/tokens/webTokens";
import { mapPinLook } from "./mapPinLook";

const ICON_SIZE = 21;
// From the pin's point up to the top of its head.
export const MAP_PIN_HEIGHT = 52;

// The searched place and the new post's place on the map (webapp
// mapPinElement.ts). The web's drop is solid, the font's has a hole: a disc
// fills it. The room around the head keeps its shadow inside the bitmap
// Android draws the marker into.
export function MapPin() {
  const look = mapPinLook(useUiTheme());
  return (
    <View collapsable={false} style={styles.root}>
      <View style={[styles.head, { backgroundColor: look.fill, borderColor: look.ring }]}>
        <Icon name="map-marker" size={ICON_SIZE} color={look.icon} />
        <View style={[styles.hole, { backgroundColor: look.icon }]} />
      </View>
      <View style={[styles.stem, { backgroundColor: look.fill }]} />
      <View style={[styles.point, { backgroundColor: look.fill }]} />
    </View>
  );
}

const HEAD = 38;
const RING = 3;
const HOLE = 6;

const styles = StyleSheet.create({
  root: { alignItems: "center", paddingTop: 5, paddingHorizontal: 8 },
  head: {
    width: HEAD,
    height: HEAD,
    borderRadius: HEAD / 2,
    borderWidth: RING,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: elevation.mapPin,
  },
  hole: {
    position: "absolute",
    width: HOLE,
    height: HOLE,
    borderRadius: HOLE / 2,
    left: HEAD / 2 - RING - HOLE / 2,
    // The hole's centre is at 9 of the icon's 24 units.
    top: HEAD / 2 - RING - ICON_SIZE / 2 + (ICON_SIZE * 9) / 24 - HOLE / 2,
  },
  stem: { width: 3, height: 9 },
  point: { width: 7, height: 7, borderRadius: 3.5, marginTop: -2 },
});
