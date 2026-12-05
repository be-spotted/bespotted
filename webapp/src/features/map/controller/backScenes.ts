import type { ProfileTab, SpotWithMetrics, UserProfile } from "@shared/app/types";
import type { ChatPerson, ChatSpot } from "@shared/features/messages/messageLogic";
import type { MessagesTab } from "@shared/features/messages/useMessages";
import { hubIdForTopic } from "@shared/lib/text";

import type { BackScene, Layers } from "@shared/features/map/navigation/backStack";
import { reopenSearch } from "./reopenSearch";
import type { SettingsPage } from "./useMapState";
import type { MapCtx } from "./useTrustPanelsWeb";

type SheetView =
  | { kind: "notifications" }
  | { kind: "saved" }
  | { kind: "messages"; tab: MessagesTab; person: ChatPerson | null; chatSpot: ChatSpot | null }
  | { kind: "settings"; page: SettingsPage }
  | { kind: "profile"; profile: UserProfile; tab: ProfileTab };

export type WebScene = BackScene & {
  spot: SpotWithMetrics | null;
  sheet: SheetView | null;
  scrollTop: number;
  // The query of the search this view was left for, shown again on return.
  search: string | null;
};

type SheetKind = SheetView["kind"];

export type SceneCtx = Pick<
  MapCtx,
  | "activeHubId"
  | "chatPerson"
  | "chatSpot"
  | "messagesTab"
  | "openChat"
  | "openMessages"
  | "profileTab"
  | "selected"
  | "setActiveHubId"
  | "setFeedFollowingOnly"
  | "setMessagesTab"
  | "setNotificationsOpen"
  | "setProfileDraftFromData"
  | "setProfileOpen"
  | "setProfileTab"
  | "setSavedSpotsOpen"
  | "setSearchExpanded"
  | "setSearchFocused"
  | "setSearchQuery"
  | "setSelected"
  | "setSettingsOpen"
  | "setSettingsPage"
  | "setViewingProfile"
  | "settingsPage"
  | "spotsById"
  | "viewingProfile"
>;

const sheetView = (c: SceneCtx, kind: SheetKind | undefined): SheetView | null => {
  if (kind === "messages") {
    return { kind, tab: c.messagesTab, person: c.chatPerson, chatSpot: c.chatSpot };
  }
  if (kind === "settings") return { kind, page: c.settingsPage };
  if (kind === "profile") {
    return c.viewingProfile ? { kind, profile: c.viewingProfile, tab: c.profileTab } : null;
  }
  return kind ? { kind } : null;
};

export function sceneOf(c: SceneCtx, layers: Layers, scrollTop: number): WebScene {
  const kind = layers.sheet?.split(":")[0] as SheetKind | undefined;
  return {
    layers,
    spot: layers.spot ? c.selected : null,
    sheet: sheetView(c, kind),
    scrollTop,
    search: null,
  };
}

// Plain setters, so no analytics event or read receipt fires for a view the
// person already saw.
export function restoreScene(c: SceneCtx, scene: WebScene) {
  const topic = scene.layers.topic;
  if (topic && c.activeHubId !== hubIdForTopic(topic)) {
    c.setFeedFollowingOnly(false);
    c.setActiveHubId(hubIdForTopic(topic));
  }
  if (scene.spot && c.selected?.id !== scene.spot.id) {
    c.setSelected(c.spotsById.get(scene.spot.id) ?? scene.spot);
  }
  if (scene.search !== null) reopenSearch(c, scene.search);
  const sheet = scene.sheet;
  if (!sheet) return;
  if (sheet.kind === "notifications") c.setNotificationsOpen(true);
  else if (sheet.kind === "saved") c.setSavedSpotsOpen(true);
  else if (sheet.kind === "settings") {
    c.setSettingsPage(sheet.page);
    c.setSettingsOpen(true);
  } else if (sheet.kind === "messages") {
    c.setMessagesTab(sheet.tab);
    if (sheet.person) c.openChat(sheet.person, sheet.chatSpot);
    else c.openMessages();
  } else {
    c.setProfileDraftFromData(sheet.profile);
    c.setViewingProfile(sheet.profile);
    c.setProfileTab(sheet.tab);
    c.setProfileOpen(true);
  }
}

const topScroller = () => {
  const scrollers = document.querySelectorAll<HTMLElement>(".sheet-layer .sheet-scroll");
  return scrollers[scrollers.length - 1] ?? null;
};

export const readSheetScroll = () => topScroller()?.scrollTop ?? 0;

// A chat keeps itself scrolled to the newest message.
export const keepsOwnScroll = (scene: WebScene) => scene.sheet?.kind === "messages" && !!scene.sheet.person;

const USER_INPUT = ["touchstart", "wheel", "pointerdown", "keydown"] as const;

// A restored list may still be loading, so the position is tried for a short
// while until the content is tall enough, or until the person moves it.
export function applySheetScroll(scrollTop: number) {
  if (scrollTop <= 0) return;
  let frames = 0;
  let stopped = false;
  const stop = () => {
    stopped = true;
    for (const type of USER_INPUT) window.removeEventListener(type, stop, true);
  };
  for (const type of USER_INPUT) window.addEventListener(type, stop, { capture: true, passive: true });
  const step = () => {
    if (stopped) return;
    const scroller = topScroller();
    if (scroller) scroller.scrollTop = scrollTop;
    if ((scroller && Math.abs(scroller.scrollTop - scrollTop) < 2) || ++frames > 60) return stop();
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
