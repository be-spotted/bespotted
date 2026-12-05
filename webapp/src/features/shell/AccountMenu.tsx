import type { RefObject } from "react";
import { mdiBellOutline, mdiBookmarkOutline, mdiCogOutline, mdiEmailOutline, mdiLogout, mdiMessageTextOutline } from "@mdi/js";
import { signOutAndForget } from "@shared/features/map/account/accountCaches";
import { SHELL_COPY } from "@shared/i18n/shellCopy";
import { SIGN_IN_PROMPT_COPY } from "@shared/i18n/signInPromptCopy";

import { mediaUrlFor } from "../../lib/media";
import { ProfileAvatar } from "../../ui/Avatar";
import { Menu, type MenuItem } from "../../ui/Menu";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";

// Phone: the avatar opens this small menu under itself, the phone's version
// of the wide rail, and the map stays in view. Like any menu it is one Back
// layer and goes away when a row is picked, so Back from the view it opened
// returns to the map, as from the rail.
export function AccountMenu({
  ctx,
  anchor,
  onClose,
}: {
  ctx: MapCtx;
  anchor: RefObject<HTMLElement | null>;
  onClose: (refocus: boolean) => void;
}) {
  const { t } = ctx;
  const name = ctx.profileDisplayName.trim() || ctx.userName;
  const copy = SHELL_COPY[ctx.language];
  const settings: MenuItem = { key: "settings", icon: mdiCogOutline, label: t.settings, run: ctx.openSettings };
  // Last and apart from the places. A guest gets the sign-in prompt from it,
  // since the form needs an account.
  const feedback: MenuItem[] =
    ctx.feedbackAvailable && !ctx.demo
      ? [{ key: "feedback", icon: mdiMessageTextOutline, label: copy.feedbackShort, divided: true, run: () => ctx.openFeedback() }]
      : [];
  const items: MenuItem[] = ctx.readOnlyGuest
    ? [
        {
          key: "sign-in",
          leading: <img src="/google-g-logo.png" alt="" width={20} height={20} />,
          label: SIGN_IN_PROMPT_COPY[ctx.language].title,
          subtitle: SIGN_IN_PROMPT_COPY[ctx.language].plain,
          run: ctx.startSignIn,
        },
        { ...settings, divided: true },
        ...feedback,
      ]
    : [
        {
          key: "profile",
          leading: <ProfileAvatar avatarUri={mediaUrlFor(ctx.effectiveUserAvatarSmall)} name={name} size={32} />,
          label: name,
          subtitle: copy.yourProfile,
          run: () => void ctx.openOwnProfile(),
        },
        { key: "notifications", icon: mdiBellOutline, label: t.notifications, count: ctx.unreadNotificationsCount, divided: true, run: ctx.openNotifications },
        ...(ctx.messagesAvailable
          ? [{ key: "messages", icon: mdiEmailOutline, label: ctx.messagesCopy.title, count: ctx.messagesBadge, run: ctx.openMessages }]
          : []),
        { key: "saved", icon: mdiBookmarkOutline, label: copy.saved, run: ctx.openSavedSpots },
        settings,
        ...feedback,
        ...(ctx.clerk
          ? [{ key: "sign-out", icon: mdiLogout, label: t.logout, divided: true, run: () => void signOutAndForget(ctx.clerk, ctx.currentUserId) }]
          : []),
      ];

  return <Menu anchor={anchor} label={copy.account} items={items} onClose={onClose} className="account-menu" />;
}
