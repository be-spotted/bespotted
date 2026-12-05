import { Marker } from "@maplibre/maplibre-react-native";
import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { radius } from "../../../ui/tokens/webTokens";
import { mapLabelLook } from "./mapLabelLook";
import { MAP_PIN_HEIGHT } from "./MapPin";

const LABEL_GAP = 2;

type DraftLocationLabelProps = { coordinate: [number, number]; label: string; light: boolean };

// A ViewAnnotation child is drawn into a bitmap on Android, which blurs text,
// so the label is a native Marker view sitting above the draggable pin.
export function DraftLocationLabel({ coordinate, label, light }: DraftLocationLabelProps) {
  const look = mapLabelLook(light);
  return (
    <Marker
      id="draft-location-label"
      lngLat={coordinate}
      anchor="bottom"
      offset={[0, -(MAP_PIN_HEIGHT + LABEL_GAP)]}
      pointerEvents="none"
    >
      <View collapsable={false} style={styles.labelRoom}>
        <View style={[styles.label, { borderColor: look.line, backgroundColor: look.surface }]}>
          <Text style={[styles.text, { color: look.text }]}>{label}</Text>
        </View>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  labelRoom: { padding: 4 },
  // A hint on the map is glass in the map's tone (webapp .map-pin-label).
  label: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  // webapp .md-label-medium
  text: { fontSize: 12, lineHeight: 16, fontWeight: "500", textAlign: "center" },
});
