import React from "react";
import type { View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import type { AppLanguage } from "../../../app/types";
import { SHELL_COPY } from "../../../i18n/shellCopy";
import { Icon } from "../../../ui/controls/Icon";
import { ScalePressable } from "../../../ui/controls/ScalePressable";
import { Avatar } from "../../../ui/lists/Avatar";
import { CountBadge } from "../../../ui/lists/CountBadge";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { layout, space } from "../../../ui/tokens/webTokens";
import { postCover } from "../postDetail/postCover";

const EDGE = 10;
const SIZE = layout.targetMin;
// Where the avatar sits, for what hangs on it while it is not drawn yet (the
// feedback note opened from Settings), as webapp feedbackAnchor.ts
// AVATAR_FALLBACK.
export const TOP_BAR_AVATAR = { top: EDGE, right: EDGE, size: SIZE } as const;

export type TopBarProps = {
  // Under a cover the buttons stay mounted and only leave the layout.
  hidden: boolean;
  language: AppLanguage;
  topInset: number;
  guest: boolean;
  userName: string;
  avatarUri: string | null;
  // Unread notifications and messages together.
  alertsCount: number;
  accountLabel: string;
  menuOpen: boolean;
  // The account menu hangs on the avatar.
  accountRef?: React.RefObject<View | null>;
  // A query is kept while search is closed.
  searching: boolean;
  onSearch: () => void;
  onAccount: () => void;
};

// Phone: two round buttons in the top right corner, over the map and over the
// list. Search grows into the search pill; the avatar opens the account menu.
export function TopBar({ hidden, language, topInset, guest, userName, avatarUri, alertsCount, accountLabel, menuOpen, accountRef, searching, onSearch, onAccount }: TopBarProps) {
  const { colors } = useUiTheme();
  const underPost = useAnimatedStyle(() => ({ opacity: postCover.value ? 0 : 1 }));
  const round = (accent = false) => ({
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: 1,
    borderColor: accent ? colors.accent : colors.border,
    backgroundColor: colors.glass,
  });
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[{ position: "absolute", top: topInset + EDGE, right: EDGE, flexDirection: "row", gap: space[2], zIndex: 130, elevation: 130, display: hidden ? "none" : "flex" }, underPost]}
    >
      <ScalePressable
        accessibilityRole="button"
        accessibilityLabel={SHELL_COPY[language].search}
        onPress={onSearch}
        hitSlop={2}
        style={round(searching)}
      >
        <Icon name="magnify" size={24} color={searching ? colors.accent : colors.textPrimary} />
      </ScalePressable>
      <ScalePressable
        ref={accountRef}
        accessibilityRole="button"
        accessibilityLabel={accountLabel}
        accessibilityState={{ expanded: menuOpen }}
        onPress={onAccount}
        hitSlop={2}
        style={round()}
      >
        {guest ? <Icon name="account-circle-outline" size={26} color={colors.textPrimary} /> : <Avatar uri={avatarUri} name={userName} size={36} />}
        {!guest ? <CountBadge count={alertsCount} onCorner /> : null}
      </ScalePressable>
    </Animated.View>
  );
}
