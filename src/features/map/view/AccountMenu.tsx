import React, { useEffect } from "react";
import { BackHandler, Image, type View } from "react-native";

import type { AppLanguage } from "../../../app/types";
import { SHELL_COPY } from "../../../i18n/shellCopy";
import type { IconName } from "../../../ui/controls/Icon";
import { Avatar } from "../../../ui/lists/Avatar";
import { WindowMenu, type MenuItem } from "../../../ui/overlays/Menu";
import { elevation } from "../../../ui/tokens/webTokens";
import type { AccountMenuKey, AccountMenuRow } from "../shell/accountMenuRows";

// shell.css .account-menu: wider than a post's menu, with the map popup's
// deeper shadow.
const ACCOUNT_MENU_MIN_WIDTH = 220;
const PROFILE_AVATAR = 32;
const GOOGLE_MARK = 20;
const GOOGLE_G_LOGO = require("../../../../assets/brand/google-g-logo.png");

const ICONS: Partial<Record<AccountMenuKey, IconName>> = {
  notifications: "bell-outline",
  messages: "email-outline",
  saved: "bookmark-outline",
  feedback: "message-text-outline",
  settings: "cog-outline",
  "sign-out": "logout",
};

export type AccountMenuProps = {
  anchor: React.RefObject<View | null>;
  open: boolean;
  language: AppLanguage;
  rows: readonly AccountMenuRow[];
  avatarUri: string | null;
  onClose: () => void;
  // The menu is closed first, so Back from the view the row opens returns to
  // the map, as from the web rail.
  onPick: (key: AccountMenuKey) => void;
};

// webapp/src/features/shell/AccountMenu.tsx: the avatar opens the shared Menu
// under itself, the phone's version of the wide rail, and the map stays in
// view. Back closes it first, before any layer of the screen, and it goes
// away when a row is picked.
export function AccountMenu({ anchor, open, language, rows, avatarUri, onClose, onPick }: AccountMenuProps) {
  useEffect(() => {
    if (!open) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose, open]);
  const leadingFor = (row: AccountMenuRow) => {
    if (row.key === "profile") return <Avatar uri={avatarUri} name={row.title} size={PROFILE_AVATAR} />;
    if (row.key === "sign-in") {
      return <Image source={GOOGLE_G_LOGO} style={{ width: GOOGLE_MARK, height: GOOGLE_MARK }} resizeMode="contain" />;
    }
    return undefined;
  };
  const items: MenuItem[] = rows.map((row) => ({
    key: row.key,
    label: row.title,
    subtitle: row.subtitle,
    count: row.count,
    divided: row.divided,
    icon: ICONS[row.key],
    leading: leadingFor(row),
    onPress: () => onPick(row.key),
  }));
  return (
    <WindowMenu
      anchor={anchor}
      open={open}
      label={SHELL_COPY[language].account}
      items={items}
      onClose={onClose}
      minWidth={ACCOUNT_MENU_MIN_WIDTH}
      shadow={elevation.mapPopup}
    />
  );
}
