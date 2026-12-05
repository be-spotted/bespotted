import React from "react";
import { Pressable, Text, View } from "react-native";

import { Icon, type IconName } from "../controls/Icon";
import { CountBadge } from "../lists/CountBadge";
import { useUiTheme } from "../theme/UiTheme";
import { nativeTargetMin, space, type } from "../tokens/webTokens";

// One row of a menu; danger is for delete and block only. A single-choice
// row has no icon: `checked` on every row of the group, true on the current
// one, and `divided` draws a line above a row that starts a group. The
// account menu also uses a picture in place of the icon, a second line and a
// count at the row's end (webapp/src/ui/Menu.tsx).
export type MenuItem = {
  key: string;
  label: string;
  icon?: IconName;
  leading?: React.ReactNode;
  subtitle?: string;
  count?: number;
  tone?: "danger";
  checked?: boolean;
  divided?: boolean;
  onPress: () => void;
};

// menu.css .menu-item.two-line.
const TWO_LINE_MIN_HEIGHT = 56;
const ICON_SIZE = 20;
// webapp menu.css .menu-item-check: the slot is kept on every row of the
// group, so each label starts at one edge whichever row is checked.
const CHECK_SLOT = 20;

// The rows of a menu. A picked row calls `onPicked` first, so the menu is
// closed before what the row opens.
export function MenuRows({
  items,
  onPicked,
  checkedRef,
}: {
  items: readonly MenuItem[];
  onPicked: () => void;
  checkedRef?: React.RefObject<View | null>;
}) {
  const { colors } = useUiTheme();
  return (
    <>
    {items.map((item) => {
      const color = item.tone === "danger" ? colors.danger : colors.textPrimary;
      const count = item.count ?? 0;
      const row = (
        <Pressable
          key={item.key}
          ref={item.checked ? checkedRef : undefined}
          accessibilityRole="menuitem"
          accessibilityLabel={count > 0 ? `${item.label} (${count})` : undefined}
          accessibilityState={item.checked === undefined ? undefined : { checked: item.checked }}
          onPress={() => {
            onPicked();
            item.onPress();
          }}
          style={({ pressed }) => ({
            minHeight: item.subtitle ? TWO_LINE_MIN_HEIGHT : nativeTargetMin,
            flexDirection: "row",
            alignItems: "center",
            gap: space[3],
            paddingHorizontal: space[4],
            backgroundColor: pressed ? colors.surfaceHover : "transparent",
          })}
        >
          {item.checked === undefined ? null : (
            <View style={{ width: CHECK_SLOT }}>
              {item.checked ? <Icon name="check" size={ICON_SIZE} color={colors.accent} /> : null}
            </View>
          )}
          {item.leading ? (
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {item.leading}
            </View>
          ) : item.icon ? (
            <Icon
              name={item.icon}
              size={ICON_SIZE}
              color={item.tone === "danger" ? colors.danger : colors.textSecondary}
            />
          ) : null}
          <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[type.body, item.subtitle ? { fontWeight: "600" } : null, { color }]}>
              {item.label}
            </Text>
            {item.subtitle ? (
              <Text numberOfLines={1} style={[type.caption, { color: colors.textSecondary }]}>
                {item.subtitle}
              </Text>
            ) : null}
          </View>
          {count > 0 ? (
            <View>
              <CountBadge count={count} ring={colors.surfaceRaised} />
            </View>
          ) : null}
        </Pressable>
      );
      return item.divided ? (
        <React.Fragment key={item.key}>
          <View style={{ height: 1, marginVertical: space[1], backgroundColor: colors.border }} />
          {row}
        </React.Fragment>
      ) : (
        row
      );
    })}
    </>
  );
}
