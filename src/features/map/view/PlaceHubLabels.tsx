import { Marker } from "@maplibre/maplibre-react-native";
import React, { memo, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import { postCountLabel } from "../spotPin";
import type { LayoutGroup } from "../spotLayout";
import type { MapCamera, MapSize } from "../spotNotePlacement";
import { HUB_LABEL_MAX_WIDTH, hubLabelShiftFor } from "./hubLabelPlacement";
import type { ScreenBox } from "./mapControls";
import { HUB_LABEL_LIFT, hubLabelFaded, hubLabelMarkerId } from "./overlayHits";
import { mapLabelLook, type MapLabelLook } from "./mapLabelLook";

// Place names on the map are glass in the map's tone, never a light bubble on
// a dark map (docs/UI_GUIDELINES.md "Map language"), and at most 150px wide
// so a name stays on screen beside its square (--bs-map-label).
const MAX_WIDTH = HUB_LABEL_MAX_WIDTH;
const ACTIVATE = [{ name: "activate" as const }];
const PLACING_OPACITY = 0.8;
// The tail ends a little under the top of the square's image.
const LIFT = HUB_LABEL_LIFT;

type MapGroup = LayoutGroup<SpotWithMetrics>;

type PlaceHubLabelsProps = {
  // Where the map rests, to keep names inside the screen; null while unknown.
  camera: MapCamera | null;
  size: MapSize | null;
  groups: MapGroup[];
  language: AppLanguage;
  // The map's own tone (the Map setting), for the glass.
  light: boolean;
  // What floats over the map: a name never sits under it.
  controls: readonly ScreenBox[];
  onPress: (group: MapGroup) => void;
  placing: boolean;
};

const PlaceHubLabel = memo(function PlaceHubLabel({
  faded,
  group,
  language,
  look,
  onPress,
  placing,
  shiftX,
}: {
  faded: boolean;
  shiftX: number;
  group: MapGroup;
  language: AppLanguage;
  look: MapLabelLook;
  onPress: (group: MapGroup) => void;
  placing: boolean;
}) {
  const place = group.place;
  if (!place) return null;
  const count = group.total ?? group.spots.length;
  const more = place.mergedCities ? `+${place.mergedCities}` : null;
  return (
    <Marker
      id={hubLabelMarkerId(group.id)}
      lngLat={[group.longitude, group.latitude]}
      anchor="bottom"
      offset={[shiftX, LIFT]}
      pointerEvents="none"
    >
      <View
        collapsable={false}
        style={[styles.root, placing && styles.placing, faded && styles.faded]}
        accessible
        accessibilityRole="button"
        accessibilityActions={ACTIVATE}
        onAccessibilityAction={() => {
          if (!placing) onPress(group);
        }}
        accessibilityLabel={`${more ? `${place.name} ${more}` : place.name}, ${postCountLabel(count, language)}`}
      >
        <View style={[styles.body, { borderColor: look.line, backgroundColor: look.surface }]}>
          <Text numberOfLines={1} style={[styles.text, styles.name, { color: look.text }]}>
            {place.name}
          </Text>
          {more ? <Text style={[styles.text, { color: look.text }]}>{more}</Text> : null}
        </View>
        <View style={[styles.tail, { borderTopColor: look.line, transform: [{ translateX: -shiftX }] }]} />
      </View>
    </Marker>
  );
});

// The name over each place's square. The squares are map layers
// (SpotMarkerLayers); a name is text that must fit, so it is a native view.
// It takes no touch: a tap on it is found from the map's tap (overlayHits.ts),
// so a pan that starts on a name moves the map and never opens the place.
export function PlaceHubLabels({ camera, controls, size, groups, language, light, onPress, placing }: PlaceHubLabelsProps) {
  const look = useMemo(() => mapLabelLook(light), [light]);
  return (
    <>
      {groups.map((group) => (
        <PlaceHubLabel
          key={group.id}
          faded={!!camera && !!size && hubLabelFaded(group, camera, size, controls)}
          group={group}
          language={language}
          look={look}
          onPress={onPress}
          placing={placing}
          shiftX={hubLabelShiftFor(group, camera, size)}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center" },
  placing: { opacity: PLACING_OPACITY },
  faded: { opacity: 0 },
  body: {
    flexDirection: "row",
    gap: 4,
    maxWidth: MAX_WIDTH,
    height: 26,
    paddingHorizontal: 12,
    alignItems: "center",
    borderRadius: 13,
    borderWidth: 1,
  },
  text: { fontSize: 13, fontWeight: "500", includeFontPadding: false },
  name: { flexShrink: 1 },
  tail: {
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderTopWidth: 4,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
  },
});
