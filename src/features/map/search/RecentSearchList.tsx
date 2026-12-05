import React from "react";
import { Pressable, Text, View } from "react-native";

import type { AppLanguage } from "../../../app/types";
import { SEARCH_COPY } from "../../../i18n/searchCopy";
import { Icon } from "../../../ui/controls/Icon";
import { IconButton } from "../../../ui/controls/IconButton";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { radius, space, type } from "../../../ui/tokens/webTokens";
import { SearchPanel } from "./SearchPanel";

// webapp styles/recentSearch.css and layout.css .search-suggestion-item: a 40
// tall caption line with "Clear all", then 56 tall rows with the history icon
// in a 36 circle, the search in body text and its own remove X.
const HEAD_MIN_HEIGHT = 40;
const CLEAR_MIN_HEIGHT = 32;
const ROW_MIN_HEIGHT = 56;
const ICON_BOX = 36;

// The focused, empty search: the searches run on this phone, newest first,
// each removable, and one way to clear them all. A tap keeps the keyboard up
// and puts the search back in the field.
export function RecentSearchList({
  language,
  maxHeight,
  onClear,
  onForget,
  onPick,
  recent,
}: {
  language: AppLanguage;
  maxHeight: number;
  onClear: () => void;
  onForget: (query: string) => void;
  onPick: (query: string) => void;
  recent: string[];
}) {
  const { colors } = useUiTheme();
  const copy = SEARCH_COPY[language];
  const head = (
    <View
      style={{
        minHeight: HEAD_MIN_HEIGHT,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space[3],
        paddingTop: space[1],
        paddingLeft: space[4],
        paddingRight: space[2],
      }}
    >
      <Text accessibilityRole="header" style={[type.label, { color: colors.textSecondary }]}>
        {copy.recentTitle}
      </Text>
      <Pressable
        accessibilityRole="button"
        hitSlop={{ top: 8, bottom: 8 }}
        onPress={onClear}
        style={({ pressed }) => ({
          minHeight: CLEAR_MIN_HEIGHT,
          paddingHorizontal: space[2],
          borderRadius: radius.sm,
          justifyContent: "center",
          backgroundColor: pressed ? colors.surfaceHover : "transparent",
        })}
      >
        <Text style={[type.label, { color: colors.accent }]}>{copy.recentClear}</Text>
      </Pressable>
    </View>
  );
  return (
    <SearchPanel head={head} maxHeight={maxHeight}>
      {recent.map((query) => (
        <View key={query} style={{ flexDirection: "row", alignItems: "center", paddingRight: space[2] }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={query}
            onPress={() => onPick(query)}
            style={({ pressed }) => ({
              flex: 1,
              minWidth: 0,
              minHeight: ROW_MIN_HEIGHT,
              paddingVertical: space[2],
              paddingLeft: space[4],
              paddingRight: space[2],
              flexDirection: "row",
              alignItems: "center",
              gap: space[3],
              backgroundColor: pressed ? colors.surfaceHover : "transparent",
            })}
          >
            <View
              style={{
                width: ICON_BOX,
                height: ICON_BOX,
                borderRadius: ICON_BOX / 2,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.surfaceHover,
              }}
            >
              <Icon name="history" size={20} color={colors.textSecondary} />
            </View>
            <Text numberOfLines={1} style={[type.body, { flex: 1, minWidth: 0, color: colors.textPrimary }]}>
              {query}
            </Text>
          </Pressable>
          <IconButton icon="close" size={18} tone="variant" label={copy.recentRemove(query)} onPress={() => onForget(query)} />
        </View>
      ))}
    </SearchPanel>
  );
}
