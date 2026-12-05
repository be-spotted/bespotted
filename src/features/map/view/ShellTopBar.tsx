import React, { startTransition, useEffect, useRef, useState } from "react";
import type { View } from "react-native";

import { useAppToast } from "../../../app/AppOverlays";
import type { AppLanguage } from "../../../app/types";
import { mediaUrlFor } from "../../../lib/media";
import { FeedbackNote, type FeedbackNoteContext } from "../../moderation/FeedbackNote";
import { FeedbackThanks } from "../../moderation/FeedbackThanks";
import { signOutAndForget } from "../account/accountCaches";
import { MAP_COPY } from "../mapCopy";
import { accountButtonLabel, accountMenuRows, type AccountMenuKey } from "../shell/accountMenuRows";
import { AccountMenu } from "./AccountMenu";
import { useStoreValue, valueStore } from "../../../lib/valueStore";
import { TopBar } from "./TopBar";

export type ShellTopBarContext = FeedbackNoteContext & {
  clerk?: { signOut: () => unknown } | null;
  currentUserId: string;
  demo: boolean;
  effectiveUserAvatar: string | null;
  feedbackAvailable: boolean;
  fullScreenOpen: boolean;
  language: AppLanguage;
  messagesAvailable: boolean;
  messagesBadge: number;
  messagesCopy: { title: string };
  onRequireAuth?: (reason: string) => void;
  openFeedback: (source: "account_menu") => void;
  openMessages: () => void;
  openNotifications: () => void;
  openOwnProfile: () => void | Promise<void>;
  openSavedSpots: () => void;
  openSettings: () => void;
  placing: boolean;
  profileAvatarSmallUrl: string | null;
  profileDisplayName: string;
  readOnlyGuest: boolean;
  searchExpanded: boolean;
  searchQuery: string;
  setSearchExpanded: (expanded: boolean) => void;
  setSearchFocused: (focused: boolean) => void;
  topUiInset: number;
  unreadNotificationsCount: number;
  userName: string;
};

// Whether the account menu is open. Only the top bar draws it and the menu
// takes Back itself, so opening it renders nothing else of the map screen.
const accountMenu = valueStore(false);
const MENU_BUILD_AFTER_MS = 2000;
const closeAccountMenu = () => accountMenu.set(false);

// The top bar, and what hangs on its avatar: the account menu and the
// feedback note with its thanks, fed from the map screen.
export function ShellTopBar({ ctx }: { ctx: ShellTopBarContext }) {
  const toast = useAppToast();
  const avatarRef = useRef<View>(null);
  const avatarShown = !ctx.fullScreenOpen && !ctx.searchExpanded && !ctx.placing;
  // The menu hangs on the avatar: when the avatar leaves the screen the menu
  // is closed, and does not come back with it.
  const accountMenuOpen = useStoreValue(accountMenu);
  // Built hidden a moment after start and then kept, so an open makes no views.
  const [menuBuilt, setMenuBuilt] = useState(false);
  if (accountMenuOpen && !menuBuilt) setMenuBuilt(true);
  useEffect(() => {
    const timer = setTimeout(() => startTransition(() => setMenuBuilt(true)), MENU_BUILD_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!avatarShown && accountMenuOpen) accountMenu.set(false);
  }, [accountMenuOpen, avatarShown]);
  const guest = ctx.readOnlyGuest;
  const messages = ctx.messagesAvailable ? { title: ctx.messagesCopy.title, count: ctx.messagesBadge } : null;
  const name = ctx.profileDisplayName.trim() || ctx.userName;
  const avatarUri = mediaUrlFor(ctx.profileAvatarSmallUrl || ctx.effectiveUserAvatar);
  const open: Record<AccountMenuKey, () => void> = {
    "sign-in": () => ctx.onRequireAuth?.("account_menu"),
    profile: () => void ctx.openOwnProfile(),
    notifications: ctx.openNotifications,
    messages: ctx.openMessages,
    saved: ctx.openSavedSpots,
    feedback: () => ctx.openFeedback("account_menu"),
    settings: ctx.openSettings,
    "sign-out": async () => {
      try {
        await signOutAndForget(ctx.clerk, ctx.currentUserId);
      } catch {
        toast(MAP_COPY[ctx.language].signOutFailed);
      }
    },
  };
  const label = { language: ctx.language, guest, unreadNotifications: ctx.unreadNotificationsCount, messages };
  return (
    <>
      <TopBar
        hidden={!avatarShown}
        language={ctx.language}
        topInset={ctx.topUiInset}
        guest={guest}
        userName={name}
        avatarUri={avatarUri}
        alertsCount={ctx.unreadNotificationsCount + (messages?.count ?? 0)}
        accountLabel={accountButtonLabel(label)}
        menuOpen={accountMenuOpen}
        accountRef={avatarRef}
        searching={!!ctx.searchQuery.trim()}
        onSearch={() => {
          ctx.setSearchFocused(true);
          ctx.setSearchExpanded(true);
        }}
        onAccount={() => {
          // The note hangs on this button: a tap puts it away, and the menu
          // never opens over it. The button lies over the menu's backdrop, so
          // a tap on it while the menu is open closes the menu.
          if (ctx.feedbackOpen) ctx.closeFeedback();
          else accountMenu.set(!accountMenuOpen);
        }}
      />
      {menuBuilt ? (
        <AccountMenu
          anchor={avatarRef}
          open={accountMenuOpen}
          language={ctx.language}
          rows={accountMenuRows({ ...label, name, feedback: ctx.feedbackAvailable && !ctx.demo, signOut: !!ctx.clerk })}
          avatarUri={avatarUri}
          onClose={closeAccountMenu}
          onPick={(key) => open[key]()}
        />
      ) : null}
      <FeedbackNote ctx={ctx} />
      <FeedbackThanks language={ctx.language} topInset={ctx.topUiInset} />
    </>
  );
}
