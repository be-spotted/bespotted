import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import type { AppLanguage } from "../../app/types";
import { UI_COPY } from "../../i18n/copyUi";
import { IconButton } from "../controls/IconButton";
import { useUiTheme } from "../theme/UiTheme";
import { space, type } from "../tokens/webTokens";
import { SheetWindow } from "./SheetWindow";
import { useSheetGrow, type SheetGrow } from "./useSheetGrow";

// webapp/src/ui/Sheet.tsx: a full-screen layer over the map. On a phone it
// grows out of the control that was tapped and shrinks back into it
// (useSheetGrow); with no tap behind it, it rises 24dp from half opacity in
// 200ms. Back is handled by the screen that owns the layer stack, as on the
// web, so this only owns layout and motion. A screen that passes `closing`
// stays mounted while it shrinks, until `onClosed`.
export function Sheet({
  label,
  modal = false,
  closing,
  onClosed,
  children,
}: React.PropsWithChildren<{ label: string; modal?: boolean; closing?: boolean; onClosed?: () => void }>) {
  const grow = useSheetGrow({ closing, onClosed });
  return (
    <SheetFrame grow={grow} label={label} modal={modal} closing={closing}>
      {children}
    </SheetFrame>
  );
}

// The layer itself, for a screen that drives its own grow (the post, whose
// finger pull moves it).
export function SheetFrame({
  grow,
  label,
  modal = false,
  closing = false,
  children,
}: React.PropsWithChildren<{ grow: SheetGrow; label: string; modal?: boolean; closing?: boolean }>) {
  const { colors } = useUiTheme();
  return (
    <View
      accessibilityLabel={label}
      accessibilityViewIsModal={modal}
      importantForAccessibility={closing ? "no-hide-descendants" : "auto"}
      pointerEvents={closing ? "none" : "auto"}
      style={StyleSheet.absoluteFill}
    >
      <SheetWindow grow={grow} background={colors.canvas}>
        {children}
      </SheetWindow>
    </View>
  );
}

export type SheetNav = {
  // back: every view; it returns to what it was opened from. close: only a
  // task that cancels (the composer, profile editing).
  kind: "back" | "close";
  language: AppLanguage;
  onPress: () => void;
  disabled?: boolean;
};

const HEADER = { minHeight: 64, gap: 4, paddingHorizontal: 6 } as const;

// A panel's top row: back or close on the left, the title with an optional
// muted line under it (or a custom block in its place), actions on the right.
export function SheetHeader({
  nav,
  title,
  subtitle,
  center,
  bordered = true,
  titleStyle,
  children,
}: React.PropsWithChildren<{
  nav?: SheetNav;
  title?: string;
  subtitle?: string;
  center?: React.ReactNode;
  bordered?: boolean;
  // An animated style for the title block, such as the profile's name that
  // fades in once the page's own name has scrolled away.
  titleStyle?: React.ComponentProps<typeof Animated.View>["style"];
}>) {
  const { colors } = useUiTheme();
  return (
    <View
      style={{
        minHeight: HEADER.minHeight,
        flexDirection: "row",
        alignItems: "center",
        gap: HEADER.gap,
        paddingHorizontal: HEADER.paddingHorizontal,
        borderBottomWidth: bordered ? 1 : 0,
        borderBottomColor: colors.border,
      }}
    >
      {nav ? (
        <IconButton
          icon={nav.kind === "back" ? "arrow-left" : "close"}
          label={nav.kind === "back" ? UI_COPY[nav.language].uiBack : UI_COPY[nav.language].uiClose}
          disabled={nav.disabled}
          onPress={nav.onPress}
        />
      ) : null}
      {title !== undefined ? (
        <Animated.View style={[{ flex: 1, minWidth: 0, justifyContent: "center", paddingLeft: space[1] }, titleStyle]}>
          <Text accessibilityRole="header" numberOfLines={1} style={[type.title, { color: colors.textPrimary }]}>
            {title}
          </Text>
          {subtitle ? (
            <Text numberOfLines={1} style={[type.caption, { color: colors.textSecondary }]}>
              {subtitle}
            </Text>
          ) : null}
        </Animated.View>
      ) : (
        center
      )}
      {children}
    </View>
  );
}
