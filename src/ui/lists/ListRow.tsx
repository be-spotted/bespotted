import React from "react";
import { Pressable, Text, View } from "react-native";

import { FocusRing, PressLayer, usePressState, type PreviewState } from "../controls/pressState";
import { useUiTheme } from "../theme/UiTheme";
import { radius, space, type } from "../tokens/webTokens";

// webapp/src/ui/ListRow.tsx: a leading picture, a bold title, a muted line, an
// optional third line of up to two lines, and one action on the right. The row
// opens its subject; the action is a separate control beside it. Rows are
// divided by a 1px line, never floating cards. `dense` is the search
// dropdown's row (styles/layout.css .search-suggestion-item): 56px, a 600
// title, a caption line and a muted `trailing` word at the end.
const ROW_MIN_HEIGHT = 64;
const DENSE_MIN_HEIGHT = 56;
const DETAIL_GAP = 2;

export function ListRow({
  leading,
  title,
  subtitle,
  detail,
  openLabel,
  onOpen,
  action,
  centered = false,
  divider = true,
  insetStart = space[4],
  dense = false,
  trailing,
  previewState,
}: {
  leading?: React.ReactNode;
  title: string;
  subtitle?: string;
  detail?: string;
  openLabel?: string;
  onOpen: () => void;
  action?: React.ReactNode;
  centered?: boolean;
  divider?: boolean;
  insetStart?: number;
  dense?: boolean;
  trailing?: string;
  previewState?: PreviewState;
}) {
  const { colors } = useUiTheme();
  const press = usePressState(previewState);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: space[2],
        paddingRight: action ? space[4] : 0,
        borderBottomWidth: divider ? 1 : 0,
        borderBottomColor: colors.border,
        backgroundColor: press.focused ? colors.surfaceHover : "transparent",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={openLabel}
        onPress={onOpen}
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: dense ? DENSE_MIN_HEIGHT : ROW_MIN_HEIGHT,
          paddingVertical: dense ? space[2] : space[3],
          paddingLeft: insetStart,
          paddingRight: action ? 0 : space[4],
          flexDirection: "row",
          alignItems: centered ? "center" : "flex-start",
          gap: space[3],
        }}
        {...press.handlers}
      >
        <PressLayer color={colors.surfaceHover} radius={0} press={press.layer} />
        {leading ? <View>{leading}</View> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={[type.body, { fontWeight: dense ? "600" : "700", color: colors.textPrimary }]}>
            {title}
          </Text>
          {subtitle ? (
            <Text numberOfLines={1} style={[dense ? type.caption : type.body, { color: colors.textSecondary }]}>
              {subtitle}
            </Text>
          ) : null}
          {detail ? (
            <Text numberOfLines={2} style={[type.body, { marginTop: DETAIL_GAP, color: colors.textPrimary }]}>
              {detail}
            </Text>
          ) : null}
        </View>
        {trailing ? (
          <Text numberOfLines={1} style={[type.caption, { color: colors.textTertiary }]}>
            {trailing}
          </Text>
        ) : null}
        <FocusRing visible={press.focused} radius={radius.sm} inset />
      </Pressable>
      {action ? <View>{action}</View> : null}
    </View>
  );
}
