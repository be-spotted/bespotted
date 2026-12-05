import React, { startTransition, useEffect, useRef, useState } from "react";
import { TextInput, View } from "react-native";
import { KeyboardController } from "react-native-keyboard-controller";
import Animated from "react-native-reanimated";
import { useSafeAreaFrame } from "react-native-safe-area-context";

import type { AppLanguage, SearchSuggestion } from "../../../app/types";
import { IconButton } from "../../../ui/controls/IconButton";
import { Spinner } from "../../../ui/controls/Spinner";
import { CSS_EASE_OUT, useEnter } from "../../../ui/motion/useEnter";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { focusRing, layout, radius, space } from "../../../ui/tokens/webTokens";
import { RecentSearchList } from "../search/RecentSearchList";
import { SearchSuggestionList } from "../search/SearchSuggestionList";
import { useRecentSearches } from "../search/useRecentSearches";
import { useSearchOutsideTouch } from "../search/SearchOutsideTouch";
import { useSearchText } from "../search/useSearchText";
import { useSteadySuggestions } from "../search/useSteadySuggestions";
import { useKeyboardHeight } from "./useKeyboardHeight";
import type { FeedLevel } from "../feed/sheetStops";
import type { AppCopy } from "./viewTypes";

export type SearchSectionContext = {
  clearSearch: () => void;
  fullScreenOpen: boolean;
  language: AppLanguage;
  peopleSearchUnavailable: boolean;
  placeSearchFailed: boolean;
  searchExpanded: boolean;
  searchFocused: boolean;
  searchPlace: () => void | Promise<void>;
  searchQuery: string;
  searchSuggestions: SearchSuggestion[];
  searchSuggestionsPending: boolean;
  searching: boolean;
  selectSearchSuggestion: (suggestion: SearchSuggestion) => void;
  setSearchExpanded: (expanded: boolean) => void;
  setSearchFocused: (focused: boolean) => void;
  setSearchQuery: (query: string) => void;
  showSearchEmpty: boolean;
  showSearchSuggestionPanel: boolean;
  snapFeedSheet: (level: FeedLevel) => void;
  t: AppCopy;
  topUiInset: number;
};

// webapp styles/layout.css .search-section.phone: 10px from the edges, the
// pill 44px, the dropdown 8px under it and at most min(50dvh, 372px) tall.
const EDGE = 10;
const PILL_HEIGHT = layout.targetMin;
const PANEL_MAX = 372;
const GROW = { ms: 200, curve: CSS_EASE_OUT } as const;

// A result that moves the map lowers the list to the card row, so the move
// shows. A hub with posts opens its panel over the list instead.
const movesMap = (suggestion: SearchSuggestion) =>
  suggestion.kind === "place" || (suggestion.kind === "hub" && !suggestion.spots.length) || suggestion.kind === "spot";

// Keyboard.dismiss blurs the field by its React tag, and the field unmounts
// in the same commit as the search closes: the blur misses and the keyboard
// stays up with no field (device test F04). This hides it natively instead.
const closeKeyboard = () => void KeyboardController.dismiss();

// Built ahead, hidden, a while after the start, so opening search only shows
// it, as the account menu does: the field alone took about 40 ms of new views.
const BUILD_AFTER_MS = 5000;

export function SearchSection({ ctx }: { ctx: SearchSectionContext }) {
  const shown = !ctx.fullScreenOpen && ctx.searchExpanded;
  const [ahead, setAhead] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => startTransition(() => setAhead(true)), BUILD_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  const built = useRef(false);
  if (shown || ahead) built.current = true;
  return built.current ? <SearchPill ctx={ctx} shown={shown} /> : null;
}

// webapp SearchSection on a phone: the search button grows into this pill
// over the map, with the back arrow, the field, clear and the spinner, and
// the suggestions in a dropdown under it. The map stays visible.
function SearchPill({ ctx, shown }: { ctx: SearchSectionContext; shown: boolean }) {
  const { colors } = useUiTheme();
  const { t } = ctx;
  const inputRef = useRef<TextInput>(null);
  const window = useSafeAreaFrame();
  const keyboardHeight = useKeyboardHeight();
  const enter = useEnter({ ...GROW, shown });
  const { text, change, synced } = useSearchText(ctx.searchQuery, ctx.setSearchQuery);
  const trimmed = text.trim();
  const view = useSteadySuggestions({
    query: trimmed,
    items: ctx.searchSuggestions,
    pending: ctx.searchSuggestionsPending || !synced,
    emptyEligible: ctx.showSearchEmpty,
  });
  const answered = !view.stale && !view.showLoading;
  const recents = useRecentSearches();
  const showRecents = !trimmed && recents.recent.length > 0;
  // Enter before the answer for the typed text: run it once the answer is in.
  const submitLater = useRef(false);

  const expand = () => {
    if (ctx.searchFocused && ctx.searchExpanded) return;
    startTransition(() => {
      ctx.setSearchFocused(true);
      ctx.setSearchExpanded(true);
    });
  };

  // A search counts as run once a result is picked or the place search runs.
  const select = (suggestion: SearchSuggestion) => {
    recents.remember(trimmed);
    closeKeyboard();
    if (movesMap(suggestion)) ctx.snapFeedSheet("peek");
    ctx.selectSearchSuggestion(suggestion);
  };

  const close = () => {
    closeKeyboard();
    ctx.clearSearch();
  };

  // webapp SearchSection: X empties the field and keeps search open; the back
  // arrow and Back close it.
  const clearText = () => {
    change("");
    submitLater.current = false;
    inputRef.current?.focus();
    expand();
  };

  // A recent search goes back in the field, which keeps the focus.
  const fillRecent = (query: string) => {
    change(query);
    inputRef.current?.focus();
    expand();
  };

  // Shown, the field takes the focus when the entry has played. A focus at the
  // layout event missed when the event came before the effect that armed it
  // (one tap, no keyboard), and the keyboard rising in the entry's first
  // frames stalled the UI thread, so the entry jumped to its end. Hidden, the
  // field keeps its focus and the keyboard would stay up.
  const wasShown = useRef(false);
  useEffect(() => {
    if (!shown && wasShown.current) closeKeyboard();
    wasShown.current = shown;
    if (!shown) return;
    const timer = setTimeout(() => inputRef.current?.focus(), GROW.ms);
    return () => clearTimeout(timer);
  }, [shown]);

  // A touch outside the pill puts the field away: the keyboard goes down. An
  // empty field then closes search, as any blur does (onBlur).
  const touch = useSearchOutsideTouch(
    shown
      ? () => {
          if (!inputRef.current?.isFocused()) return;
          inputRef.current.blur();
          closeKeyboard();
        }
      : null,
  );

  const submitSearch = () => {
    if (trimmed && !answered) {
      submitLater.current = true;
    } else if (trimmed) {
      if (view.items.length > 0) select(view.items[0]);
      else {
        recents.remember(trimmed);
        closeKeyboard();
        ctx.snapFeedSheet("peek");
        void ctx.searchPlace();
      }
    } else {
      inputRef.current?.focus();
      expand();
    }
  };

  useEffect(() => {
    if (!submitLater.current || !answered) return;
    submitLater.current = false;
    submitSearch();
  });

  const top = ctx.topUiInset + EDGE;
  const roomAbove = window.height - keyboardHeight - top - PILL_HEIGHT - space[2] - EDGE;
  const panelMax = Math.max(0, Math.min(window.height * 0.5, PANEL_MAX, roomAbove));

  return (
    <View
      pointerEvents="box-none"
      collapsable={false}
      onTouchStart={touch.inside}
      style={{ position: "absolute", top, left: EDGE, right: EDGE, gap: space[2], zIndex: 140, elevation: 140, display: shown ? "flex" : "none" }}
    >
      <Animated.View
        style={[
          {
            minHeight: PILL_HEIGHT,
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            paddingLeft: space[1],
            paddingRight: space[1],
            borderRadius: radius.pill,
            borderWidth: 1,
            borderColor: colors.border,
            // The web's glass has an 8px backdrop blur RN cannot draw, so map
            // labels and the list header read through it (F14): its opaque base.
            backgroundColor: colors.surfaceRaised,
            boxShadow: ctx.searchFocused ? `0 0 0 ${focusRing.width}px ${colors.focus}` : undefined,
          },
          enter,
        ]}
      >
        <IconButton icon="arrow-left" size={22} label={t.back} onPress={close} />
        <TextInput
          ref={inputRef}
          accessibilityLabel={t.searchPlaceholder}
          placeholder={ctx.searching ? t.searchActive : t.searchPlaceholder}
          placeholderTextColor={colors.textSecondary}
          value={text}
          onChangeText={(value) => {
            change(value);
            expand();
          }}
          onFocus={expand}
          onBlur={() => {
            ctx.setSearchFocused(false);
            if (!trimmed) ctx.setSearchExpanded(false);
          }}
          returnKeyType="search"
          submitBehavior="submit"
          onSubmitEditing={submitSearch}
          autoCorrect={false}
          autoCapitalize="none"
          selectionColor={colors.accent}
          style={{ flex: 1, minWidth: 0, height: PILL_HEIGHT, paddingHorizontal: 6, paddingVertical: 0, fontSize: 16, color: colors.textPrimary }}
        />
        {trimmed ? <IconButton icon="close" size={20} label={t.clearSearch} onPress={clearText} /> : null}
        {ctx.searching ? <Spinner size={20} label={t.searchingPlaces} /> : null}
      </Animated.View>
      {showRecents ? (
        <RecentSearchList
          language={ctx.language}
          maxHeight={panelMax}
          recent={recents.recent}
          onClear={recents.clear}
          onForget={recents.forget}
          onPick={fillRecent}
        />
      ) : ctx.showSearchSuggestionPanel ? (
        <SearchSuggestionList
          language={ctx.language}
          view={view}
          query={trimmed}
          peopleSearchUnavailable={ctx.peopleSearchUnavailable}
          placeSearchFailed={ctx.placeSearchFailed}
          maxHeight={panelMax}
          onSelect={select}
        />
      ) : null}
    </View>
  );
}
