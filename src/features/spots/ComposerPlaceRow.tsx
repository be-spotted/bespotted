import React from "react";
import { Pressable, Text, View } from "react-native";

import type { AppLanguage, Spot } from "../../app/types";
import { Button } from "../../ui/controls/Button";
import { Icon } from "../../ui/controls/Icon";
import { IconButton } from "../../ui/controls/IconButton";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { radius, space } from "../../ui/tokens/webTokens";
import { SPOT_COMPOSER_COPY } from "./spotComposerCopy";
import { usePostedBefore } from "./usePostedBefore";

// webapp ComposerPlaceRow (composer.css .composer-place-row): one 40 tall
// line, the pin, the place name cut with an ellipsis, then one locate button.
// On a phone the pin and the name are one button with a small pencil
// (.composer-place-change) that lowers the sheet; at peek "Gotowe" raises it.
const ROW_HEIGHT = 40;
const EDIT_ICON = 16;
const NAME = { fontSize: 14, lineHeight: 20, fontWeight: "500" } as const;
const SMALL = { fontSize: 12, lineHeight: 16 } as const;
const PRIVACY_INDENT = 28;

export type ComposerPlace = {
  /** The hub or named place the pin is in, or null on a bare point. */
  draftHubName: string | null;
  draftPlaceName: string | null;
  /** The sheet's stop: "peek" while the pin is being moved. */
  lowered: boolean;
  locating: boolean;
  /** A new post's pin moves on the map; an edited post keeps its place. */
  movable: boolean;
  onLocate: () => void;
  onLower: () => void;
  onRaise: () => void;
  spots: Pick<Spot, "mine">[];
};

// Where the post goes, in one line. How to move the pin lives on the map, in
// the pin's own note; the privacy line keeps its room while hidden, so
// dragging the pin never moves the form. It has no info button.
export function ComposerPlaceRow({ language, place }: { language: AppLanguage; place: ComposerPlace }) {
  const { colors } = useUiTheme();
  const copy = SPOT_COMPOSER_COPY[language];
  const postedBefore = usePostedBefore(place.spots);
  const name = place.draftHubName ?? place.draftPlaceName ?? copy.selectedPointShort;
  const pin = (
    <View style={{ marginRight: space[1] }}>
      <Icon name="map-marker-outline" size={20} color={colors.accent} />
    </View>
  );
  if (!place.movable) {
    return (
      <View accessibilityLabel={copy.selectedPlace} style={{ minHeight: ROW_HEIGHT, flexDirection: "row", alignItems: "center", gap: space[1] }}>
        {pin}
        <Text numberOfLines={1} style={[NAME, { flex: 1, minWidth: 0, color: colors.textPrimary }]}>
          {name}
        </Text>
      </View>
    );
  }
  // A bare point is where someone might mark a home, so the line stays there.
  const barePoint = !place.draftHubName && !place.draftPlaceName;
  const privacyShown = !postedBefore || barePoint;
  const spoken = place.draftHubName ? `${copy.landsInHub} ${name}` : name;
  const nameText = (
    <Text
      accessibilityLiveRegion="polite"
      numberOfLines={1}
      style={[NAME, { flexShrink: 1, minWidth: 0, color: colors.textPrimary }]}
    >
      {name}
    </Text>
  );
  return (
    <View style={{ gap: 2 }}>
      <View
        accessibilityLabel={copy.selectedPlace}
        accessibilityHint={`${copy.movePinHelp} ${copy.locationPrivacy}`}
        style={{ minHeight: ROW_HEIGHT, flexDirection: "row", alignItems: "center", gap: space[1] }}
      >
        {place.lowered ? (
          <View accessibilityLabel={spoken} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" }}>
            {pin}
            {nameText}
          </View>
        ) : (
          // The name itself lowers the sheet so the pin can be moved.
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${spoken}, ${copy.movePin}`}
            onPress={place.onLower}
            style={({ pressed }) => ({
              flex: 1,
              minWidth: 0,
              minHeight: ROW_HEIGHT,
              marginLeft: -space[2],
              paddingHorizontal: space[2],
              borderRadius: radius.sm,
              flexDirection: "row",
              alignItems: "center",
              gap: space[1],
              backgroundColor: pressed ? colors.surfaceHover : "transparent",
            })}
          >
            <View style={{ flexShrink: 1, minWidth: 0, flexDirection: "row", alignItems: "center" }}>
              {pin}
              {nameText}
            </View>
            <Icon name="pencil-outline" size={EDIT_ICON} color={colors.textSecondary} />
          </Pressable>
        )}
        <IconButton icon="crosshairs-gps" label={copy.myLocation} size={22} tone="variant" loading={place.locating} onPress={place.onLocate} />
        {place.lowered ? <Button size="compact" mode="contained" label={copy.movePinDone} onPress={place.onRaise} /> : null}
      </View>
      <Text
        numberOfLines={1}
        style={[SMALL, { paddingLeft: PRIVACY_INDENT, color: colors.textSecondary, opacity: privacyShown ? 1 : 0 }]}
        importantForAccessibility={privacyShown ? "auto" : "no-hide-descendants"}
      >
        {copy.privacyShort}
      </Text>
    </View>
  );
}
