import type { ProfileTab, SpotWithMetrics, UserProfile } from "../../../app/types";
import { hubIdForTopic } from "../../../lib/text";
import type { ChatPerson, ChatSpot } from "../../messages/messageLogic";
import type { MessagesTab } from "../../messages/useMessages";
import type { BackScene, Layers } from "./backStack";

type SheetView =
  | { kind: "notifications" }
  | { kind: "saved" }
  | { kind: "settings" }
  | { kind: "messages"; tab: MessagesTab; person: ChatPerson | null; chatSpot: ChatSpot | null }
  | { kind: "profile"; profile: UserProfile; tab: ProfileTab };

export type MapScene = BackScene & { spot: SpotWithMetrics | null; sheet: SheetView | null };

export type SceneSource = {
  chatPerson: ChatPerson | null;
  chatSpot: ChatSpot | null;
  messagesTab: MessagesTab;
  profileTab: ProfileTab;
  selected: SpotWithMetrics | null;
  viewingProfile: UserProfile | null;
};

// Plain setters, so no analytics event or read receipt fires again for a
// view the person already saw.
export type SceneSetters = {
  activeHubId: string;
  openChat: (person: ChatPerson, spot?: ChatSpot | null) => void;
  openMessages: () => void;
  setActiveHubId: (hubId: string) => void;
  setFeedFollowingOnly: (followingOnly: boolean) => void;
  setMessagesTab: (tab: MessagesTab) => void;
  setNotificationsOpen: (open: boolean) => void;
  setProfileDraftFromData: (profile: UserProfile) => void;
  setProfileOpen: (open: boolean) => void;
  setProfileTab: (tab: ProfileTab) => void;
  setSavedSpotsOpen: (open: boolean) => void;
  setSelected: (spot: SpotWithMetrics | null) => void;
  setSettingsOpen: (open: boolean) => void;
  setViewingProfile: (profile: UserProfile | null) => void;
  spotsById: ReadonlyMap<string, SpotWithMetrics>;
};

type SheetKind = SheetView["kind"];

const sheetView = (c: SceneSource, kind: SheetKind | undefined): SheetView | null => {
  if (kind === "messages") return { kind, tab: c.messagesTab, person: c.chatPerson, chatSpot: c.chatSpot };
  if (kind === "profile") return c.viewingProfile ? { kind, profile: c.viewingProfile, tab: c.profileTab } : null;
  return kind ? { kind } : null;
};

export function mapSceneOf(c: SceneSource, layers: Layers): MapScene {
  const kind = layers.sheet?.split(":")[0] as SheetKind | undefined;
  return { layers, spot: layers.spot ? c.selected : null, sheet: sheetView(c, kind) };
}

export function restoreMapScene(c: SceneSetters, scene: MapScene) {
  const topic = scene.layers.topic;
  if (topic && c.activeHubId !== hubIdForTopic(topic)) {
    c.setFeedFollowingOnly(false);
    c.setActiveHubId(hubIdForTopic(topic));
  }
  if (scene.spot) c.setSelected(c.spotsById.get(scene.spot.id) ?? scene.spot);
  const sheet = scene.sheet;
  if (!sheet) return;
  if (sheet.kind === "notifications") c.setNotificationsOpen(true);
  else if (sheet.kind === "saved") c.setSavedSpotsOpen(true);
  else if (sheet.kind === "settings") c.setSettingsOpen(true);
  else if (sheet.kind === "messages") {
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
