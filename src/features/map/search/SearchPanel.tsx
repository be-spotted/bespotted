import React, { useRef, useState, type ReactNode } from "react";
import { ScrollView, View } from "react-native";

import { useUiTheme } from "../../../ui/theme/UiTheme";
import { elevation, radius, space } from "../../../ui/tokens/webTokens";

// webapp layout.css .search-suggestion-panel and .search-suggestion-scroll:
// while more rows wait below, the last 24px fade out instead of a row being
// cut mid-line; scrolled to the end, or with nothing to scroll, no fade.
export const SEARCH_FADE = 24;

/** How strong the bottom fade is, 0 to 1: full while more than 24px wait below. */
export const searchFadeOpacity = (contentHeight: number, scrollY: number, viewHeight: number) =>
  Math.max(0, Math.min(SEARCH_FADE, contentHeight - scrollY - viewHeight)) / SEARCH_FADE;

// The dropdown under the search pill: a raised box that ends at its last row,
// an optional head that stays, and the rows that scroll. No "busy" state: on a
// view without a label React Native never takes it back, so TalkBack would say
// "busy" for good; the loading row announces itself.
export function SearchPanel({
  children,
  head,
  maxHeight,
}: {
  children: ReactNode;
  head?: ReactNode;
  maxHeight: number;
}) {
  const { colors } = useUiTheme();
  // Scroll events only render again when the fade changes.
  const box = useRef({ content: 0, y: 0, view: 0 });
  const [fade, setFade] = useState(0);
  const measure = (next: Partial<typeof box.current>) => {
    box.current = { ...box.current, ...next };
    setFade(searchFadeOpacity(box.current.content, box.current.y, box.current.view));
  };
  return (
    <View
      style={{
        maxHeight,
        overflow: "hidden",
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surfaceRaised,
        boxShadow: elevation.panel,
      }}
    >
      {head}
      <View style={{ flexShrink: 1 }}>
        <ScrollView
          accessibilityRole="list"
          contentContainerStyle={{ paddingVertical: space[1] }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onLayout={(event) => measure({ view: event.nativeEvent.layout.height })}
          onContentSizeChange={(_, content) => measure({ content })}
          onScroll={(event) => measure({ y: event.nativeEvent.contentOffset.y })}
        >
          {children}
        </ScrollView>
        {fade > 0 ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: SEARCH_FADE,
              opacity: fade,
              experimental_backgroundImage: `linear-gradient(to bottom, transparent, ${colors.surfaceRaised})`,
            }}
          />
        ) : null}
      </View>
    </View>
  );
}
