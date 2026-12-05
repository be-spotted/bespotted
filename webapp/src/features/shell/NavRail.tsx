import {
  mdiBell,
  mdiBellOutline,
  mdiBookmark,
  mdiAccountCircleOutline,
  mdiBookmarkOutline,
  mdiCog,
  mdiCogOutline,
  mdiEmail,
  mdiEmailOutline,
  mdiMessageText,
  mdiMessageTextOutline,
} from "@mdi/js";
import { SUPPORT_COPY } from "@shared/features/moderation/supportCopy";
import { SHELL_COPY } from "@shared/i18n/shellCopy";

import { MdiIcon } from "../../ui/MdiIcon";
import { BrandMark } from "../../ui/BrandMark";
import { ProfileAvatar } from "../../ui/Avatar";
import { NEARBY_HUB_ID } from "../../lib/config";
import { mediaUrlFor } from "../../lib/media";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { CountBadge } from "../../ui/CountBadge";
import { NavRailPeople } from "./NavRailPeople";

export const SEARCH_INPUT_ID = "map-search-input";

// The rail must always land on a clean panel with no way back to the views
// it replaced.
export const closePanels = (ctx: MapCtx) => {
  ctx.resetBackStack();
  if (ctx.profileEditorOpen) ctx.closeProfileEditor();
  if (ctx.savedSpotsOpen) ctx.setSavedSpotsOpen(false);
  if (ctx.notificationsOpen) ctx.setNotificationsOpen(false);
  if (ctx.messagesOpen) ctx.closeMessages();
  if (ctx.settingsOpen) ctx.setSettingsOpen(false);
  if (ctx.feedbackOpen) ctx.closeFeedback();
  ctx.setProfileOpen(false);
  if (ctx.replying) ctx.closeReplies();
  if (ctx.selected) ctx.closeSpotDetail();
};

// The logo: back to the start state, like the refresh, locate and Nearby
// controls pressed together. A state change reloads the feed on its own.
export const goHome = (ctx: MapCtx) => {
  const atHome = ctx.activeHubId === NEARBY_HUB_ID && !ctx.feedFollowingOnly && !ctx.feedArea;
  closePanels(ctx);
  ctx.closeSpotGroup();
  ctx.resetMapSpots();
  if (ctx.feedArea) ctx.clearFeedArea();
  if (ctx.activeHubId !== NEARBY_HUB_ID) ctx.openHub(NEARBY_HUB_ID, "rail");
  if (ctx.feedFollowingOnly) ctx.selectFeedAudience(false);
  // Only a known position: the logo must not raise a location prompt.
  if (ctx.sharedPosition) void ctx.locate(true);
  if (atHome) void ctx.loadSpots(false, true);
  requestAnimationFrame(() => document.querySelector(".feed-content")?.scrollTo({ top: 0 }));
};

type RailItem = {
  key: string;
  label: string;
  /** The tooltip, when the label is a short form of it. */
  title?: string;
  icon: string;
  activeIcon: string;
  active: boolean;
  badge?: number;
  onSelect: () => void;
};

export function NavRail({ ctx }: { ctx: MapCtx }) {
  const { t } = ctx;
  const copy = SHELL_COPY[ctx.language];
  const guest = ctx.readOnlyGuest;
  const inert = ctx.placing || ctx.composer;

  const go = (open: () => void) => () => {
    closePanels(ctx);
    open();
  };

  const items: RailItem[] = [];
  if (!guest) {
    items.push(
      {
        key: "notifications",
        label: t.notifications,
        icon: mdiBellOutline,
        activeIcon: mdiBell,
        active: ctx.notificationsOpen,
        badge: ctx.unreadNotificationsCount,
        onSelect: go(ctx.openNotifications),
      },
      ...(ctx.messagesAvailable
        ? [
            {
              key: "messages",
              label: ctx.messagesCopy.title,
              icon: mdiEmailOutline,
              activeIcon: mdiEmail,
              active: ctx.messagesOpen,
              badge: ctx.messagesBadge,
              onSelect: go(ctx.openMessages),
            },
          ]
        : []),
      {
        key: "saved",
        label: copy.saved,
        icon: mdiBookmarkOutline,
        activeIcon: mdiBookmark,
        active: ctx.savedSpotsOpen,
        onSelect: go(ctx.openSavedSpots),
      },
    );
  }
  const settings: RailItem = {
    key: "settings",
    label: t.settings,
    icon: mdiCogOutline,
    activeIcon: mdiCog,
    active: ctx.settingsOpen,
    onSelect: go(ctx.openSettings),
  };
  // The way to report a bug or an idea, above Settings for everyone; a guest
  // gets the sign-in prompt, since the form needs an account.
  const feedback: RailItem | null =
    ctx.feedbackAvailable && !ctx.demo
      ? {
          key: "feedback",
          label: copy.feedbackShort,
          title: SUPPORT_COPY[ctx.language].feedback,
          icon: mdiMessageTextOutline,
          activeIcon: mdiMessageText,
          active: ctx.feedbackOpen,
          onSelect: go(() => ctx.openFeedback()),
        }
      : null;
  const handle = ctx.viewingProfile?.mine ? ctx.viewingProfile.handle : undefined;

  return (
    <nav className={`nav-rail${inert ? " inert" : ""}`} aria-label={copy.navigation} inert={inert || undefined}>
      <button
        type="button"
        className="nav-rail-logo"
        onClick={() => goHome(ctx)}
        aria-label={copy.home}
        title={copy.home}
      >
        <BrandMark size={34} />
      </button>
      {items.length ? (
        <ul className="nav-rail-items">
          {items.map((item) => (
            <li key={item.key}>
              <RailButton item={item} />
            </li>
          ))}
        </ul>
      ) : null}
      {guest ? null : <NavRailPeople ctx={ctx} go={go} />}
      <div className="nav-rail-spacer" />
      <ul className="nav-rail-items">
        {feedback ? (
          <li>
            <RailButton item={feedback} />
          </li>
        ) : null}
        <li>
          <RailButton item={settings} />
        </li>
        {guest ? (
          <li>
            <button
              type="button"
              className="nav-rail-item"
              title={t.signIn}
              onClick={ctx.startSignIn}
            >
              <span className="nav-rail-icon">
                <MdiIcon path={mdiAccountCircleOutline} size={26} />
              </span>
              <span className="nav-rail-label">{t.signIn}</span>
            </button>
          </li>
        ) : null}
      </ul>
      {guest ? null : (
        <button
          type="button"
          className="nav-rail-account"
          title={handle ? `${ctx.userName} @${handle}` : ctx.userName}
          onClick={go(() => void ctx.openOwnProfile())}
        >
          <ProfileAvatar avatarUri={mediaUrlFor(ctx.effectiveUserAvatarSmall)} name={ctx.userName} size={40} />
          <span className="visually-hidden">{t.openProfile}</span>
        </button>
      )}
    </nav>
  );
}

function RailButton({ item }: { item: RailItem }) {
  return (
    <button
      type="button"
      className={`nav-rail-item${item.active ? " active" : ""}`}
      aria-current={item.active ? "page" : undefined}
      title={item.title ?? item.label}
      data-feedback-anchor={item.key === "feedback" ? "beside" : undefined}
      onClick={item.onSelect}
    >
      <span className="nav-rail-icon">
        <MdiIcon path={item.active ? item.activeIcon : item.icon} size={26} />
        {item.badge ? <CountBadge count={item.badge} className="nav-rail-badge" /> : null}
      </span>
      <span className="nav-rail-label">
        {item.label}
        {item.badge ? <span className="visually-hidden"> ({item.badge})</span> : null}
      </span>
    </button>
  );
}
