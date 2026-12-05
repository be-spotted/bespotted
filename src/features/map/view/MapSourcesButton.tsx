import React, { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";

import type { AppLanguage } from "../../../app/types";
import { MAP_CONTROL_LOCALE } from "../../../i18n/mapControlLocale";
import { Icon } from "../../../ui/controls/Icon";
import { mapControlColors } from "../../../ui/tokens/fixedColors";
import { radius } from "../../../ui/tokens/webTokens";
import { SOURCES_PLACE, SOURCES_SIZE } from "./mapControls";
import { mapLabelLook } from "./mapLabelLook";
import { MAP_SOURCES } from "./mapSources";
import { mapView } from "./mapViewStore";

const EDGE = 1;
const BUTTON = SOURCES_SIZE - EDGE * 2;
// maplibre's "i" is a 14.4px disk in its 24px button.
const GLYPH = 17.3;
// Room the open box leaves for the buttons on the right (feedCarousel.css).
const RIGHT_ROOM = 180 + SOURCES_PLACE.left * 2;
const HIT = (48 - SOURCES_SIZE) / 2;

type MapSourcesButtonProps = { language: AppLanguage; lightMap: boolean; topInset: number };

// The map's sources: a small disc with an "i" that opens into one box of glass
// in the map's tone, and folds again with the next tap on it or the next pan
// (maplibre-gl's compact attribution, shell.css and feedCarousel.css).
export function MapSourcesButton({ language, lightMap, topInset }: MapSourcesButtonProps) {
  const [open, setOpen] = useState(false);
  const { width } = useWindowDimensions();
  const look = mapLabelLook(lightMap);
  const tone = lightMap ? "light" : "dark";
  useEffect(() => {
    if (!open) return;
    return mapView.subscribeUserMoves(() => {
      if (mapView.isUserMoving()) setOpen(false);
    });
  }, [open]);
  return (
    <View
      style={[
        styles.box,
        { top: topInset + SOURCES_PLACE.top, maxWidth: width - RIGHT_ROOM, borderColor: look.line, backgroundColor: look.surface },
        open && styles.open,
      ]}
    >
      {open ? (
        <Text style={[styles.text, { color: look.text }]}>
          {MAP_SOURCES.map(({ text, url }) =>
            url ? (
              <Text key={text} accessibilityRole="link" onPress={() => void Linking.openURL(url).catch(() => undefined)}>
                {text}
              </Text>
            ) : (
              text
            ),
          )}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={MAP_CONTROL_LOCALE[language]["AttributionControl.ToggleAttribution"]}
        accessibilityState={{ expanded: open }}
        hitSlop={open ? { top: HIT, left: HIT, bottom: HIT } : HIT}
        onPress={() => setOpen((shown) => !shown)}
        style={[styles.button, open && { backgroundColor: mapControlColors.sourcesOpen[tone] }]}
      >
        <Icon name="information" size={GLYPH} color={mapControlColors.sourcesGlyph[tone]} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    position: "absolute",
    left: SOURCES_PLACE.left,
    minWidth: SOURCES_SIZE,
    minHeight: SOURCES_SIZE,
    borderRadius: radius.md,
    borderWidth: EDGE,
  },
  open: { paddingVertical: 2, paddingLeft: 28, paddingRight: 8 },
  text: { fontSize: 12, lineHeight: 20 },
  button: {
    position: "absolute",
    left: 0,
    top: 0,
    width: BUTTON,
    height: BUTTON,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
});
