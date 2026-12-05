import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { AppLanguage } from "../../../app/types";
import { Icon } from "../../../ui/controls/Icon";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { radius, space, type } from "../../../ui/tokens/webTokens";
import { MAP_COPY } from "../mapCopy";
import type { MapLabelLook } from "./mapLabelLook";

// Room the note leaves for the search and account buttons on the right, and
// for the map sources button on the left over the map (webapp feed.css
// .feed-stale-floating).
const TOP_ACTIONS_ROOM = 96 + 24;
const MAP_LEFT = 60;
const RETRY = 40;
const PRESSED_OPACITY = 0.78;

type MapStaleNoteProps = {
  language: AppLanguage;
  look: MapLabelLook;
  // The last load never reached the server.
  offline: boolean;
  // Over the list the note moves to the list's edge.
  overList: boolean;
  topInset: number;
  onRetry: () => void;
};

// The list on screen is an older one because its last load failed: one short
// label over the map with the retry as an icon, so the status word is never
// cut in either language. The full sentence is its accessible name. It stays
// until a load works (webapp FeedStaleNote.tsx, short).
export function MapStaleNote({ language, look, offline, overList, topInset, onRetry }: MapStaleNoteProps) {
  const { colors } = useUiTheme();
  const copy = MAP_COPY[language];
  const short = offline ? copy.feedStaleOfflineShort : copy.feedStaleShort;
  const full = offline ? copy.feedStaleOffline : copy.feedStale;
  return (
    <View pointerEvents="box-none" style={[styles.room, { top: topInset + space[4], left: overList ? space[4] : MAP_LEFT }]}>
      <View
        accessibilityRole="summary"
        accessibilityLiveRegion="polite"
        style={[styles.note, { borderColor: look.line, backgroundColor: look.surface }]}
      >
        <Text accessible accessibilityLabel={`${short}. ${full}`} style={[type.caption, { color: look.text }]}>
          {short}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.feedRetry}
          onPress={onRetry}
          hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
        >
          <Icon name="refresh" size={20} color={colors.accent} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  room: { position: "absolute", right: TOP_ACTIONS_ROOM, flexDirection: "row", zIndex: 26 },
  note: {
    flexShrink: 1,
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: space[3],
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  retry: { width: RETRY, alignSelf: "stretch", alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  pressed: { opacity: PRESSED_OPACITY },
});
