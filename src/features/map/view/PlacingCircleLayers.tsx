import { GeoJSONSource, Marker } from "@maplibre/maplibre-react-native";
import { Layer } from "./StableLayer";
import type { FilterSpecification } from "@maplibre/maplibre-gl-style-spec";
import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { useUiTheme } from "../../../ui/theme/UiTheme";
import { duration, radius } from "../../../ui/tokens/webTokens";
import { mapLabelLook } from "./mapLabelLook";
import type { PlacingCircleLabel, PlacingCircleShapes, PlacingCircleTone } from "./placingCircleShapes";
import { SPOT_HUB_LAYER } from "./SpotMarkerLayers";

// webapp hubCircleLayers.ts TONES.
const TONES: Record<PlacingCircleTone, { fill: number; line: number; width: number; dashed: boolean }> = {
  range: { fill: 0.1, line: 0.7, width: 1.5, dashed: false },
  other: { fill: 0.06, line: 0.45, width: 1, dashed: true },
};
const TONE_NAMES = Object.keys(TONES) as PlacingCircleTone[];
// The map eases in from a value it has drawn, so the circles are drawn faint
// first.
const SHOW_AFTER_MS = 48;

const toneFilter = (tone: PlacingCircleTone) => ["==", ["get", "tone"], tone] as FilterSpecification;

const CircleLabel = React.memo(function CircleLabel({ label, light }: { label: PlacingCircleLabel; light: boolean }) {
  const { colors } = useUiTheme();
  const look = mapLabelLook(light);
  const tone = label.target
    ? { backgroundColor: colors.accent, borderColor: colors.accent, color: colors.onAccent }
    : { backgroundColor: look.surface, borderColor: look.line, color: look.text };
  return (
    <Marker id={`placing-circle-${label.id}`} lngLat={label.coordinate} anchor="top" pointerEvents="none">
      <View collapsable={false} style={[styles.room, !label.target && styles.faint]}>
        <View style={[styles.label, { backgroundColor: tone.backgroundColor, borderColor: tone.borderColor }]}>
          <Text numberOfLines={1} style={[styles.text, { color: tone.color }]}>
            {label.name}
          </Text>
        </View>
      </View>
    </Marker>
  );
});

type PlacingCircleLayersProps = {
  shapes: PlacingCircleShapes;
  light: boolean;
};

// The reach of the place a new post lands in and the places around it,
// under the posts' pins, each named under its bottom edge.
export function PlacingCircleLayers({ shapes, light }: PlacingCircleLayersProps) {
  const { colors } = useUiTheme();
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced);
  useEffect(() => {
    if (shown) return;
    const timer = setTimeout(() => setShown(true), SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [shown]);
  const json = useMemo(() => JSON.stringify(shapes.data), [shapes.data]);
  const fade = { duration: reduced ? 0 : duration.base, delay: 0 };
  return (
    <>
      <GeoJSONSource id="placing-circles" data={json}>
        {TONE_NAMES.map((tone) => {
          const { fill, line, width, dashed } = TONES[tone];
          return (
            <React.Fragment key={tone}>
              <Layer
                id={`placing-circle-fill-${tone}`}
                type="fill"
                beforeId={SPOT_HUB_LAYER}
                filter={toneFilter(tone)}
                paint={{ "fill-color": colors.accent, "fill-opacity": shown ? fill : 0, "fill-opacity-transition": fade }}
              />
              <Layer
                id={`placing-circle-line-${tone}`}
                type="line"
                beforeId={SPOT_HUB_LAYER}
                filter={toneFilter(tone)}
                paint={{
                  "line-color": colors.accent,
                  "line-width": width,
                  "line-opacity": shown ? line : 0,
                  "line-opacity-transition": fade,
                  ...(dashed ? { "line-dasharray": [2, 2] } : {}),
                }}
              />
            </React.Fragment>
          );
        })}
      </GeoJSONSource>
      {shapes.labels.map((label) => (
        <CircleLabel key={label.id} label={label} light={light} />
      ))}
    </>
  );
}

// webapp mapPreviews.css .hub-circle-label-text.
const styles = StyleSheet.create({
  room: { paddingTop: 4, paddingHorizontal: 4 },
  faint: { opacity: 0.8 },
  label: {
    maxWidth: 160,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 8,
  },
  text: { fontSize: 11, lineHeight: 18, fontWeight: "500" },
});
