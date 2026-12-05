import React from "react";
import { Text, View } from "react-native";

import type { Spot } from "../../app/types";
import { Icon } from "../../ui/controls/Icon";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { type } from "../../ui/tokens/webTokens";
import { eventNoteOf, isPastEvent } from "./eventTime";

type TaggedSpot = Pick<Spot, "isMeetup" | "meetupAt" | "meetupStartsAt">;

// webapp/src/features/spots/EventTag.tsx: a meetup's one status line
// ("Spotkanie · dziś 18:00") in amber text with its icon, no fill. An event
// whose time is only the author's text keeps a bare tag with that text beside
// it, muted and outside the tag. Once the event is over the label says when it
// was, in muted text. `wrap` lets the author's text wrap under the tag (the
// open post); elsewhere it is cut on one line.
export function EventTag({ spot, label, now = Date.now(), wrap = false }: { spot: TaggedSpot; label: string; now?: number; wrap?: boolean }) {
  const { colors } = useUiTheme();
  const color = isPastEvent(spot, now) ? colors.textTertiary : colors.meetupStrong;
  const note = eventNoteOf(spot);
  return (
    <View style={{ flexDirection: "row", flexWrap: wrap ? "wrap" : "nowrap", alignItems: "center", columnGap: 4, flexShrink: 1, maxWidth: "100%" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 24, flexShrink: note ? 0 : 1, maxWidth: "100%" }}>
        <Icon name="calendar-account-outline" size={14} color={color} />
        <Text numberOfLines={1} style={[type.label, { color, flexShrink: 1 }]}>
          {label}
        </Text>
      </View>
      {note ? (
        <Text numberOfLines={wrap ? undefined : 1} style={[type.caption, { color: colors.textSecondary, flexShrink: 1 }]}>
          {`· ${note}`}
        </Text>
      ) : null}
    </View>
  );
}
