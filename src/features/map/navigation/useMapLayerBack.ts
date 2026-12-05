import { useRef } from "react";
import { Keyboard } from "react-native";

import type { FeedSheetLevel, SpotWithMetrics } from "../../../app/types";
import type { ReportDraft } from "../../moderation/reportDraft";
import { postBack, postCover } from "../postDetail/postCover";
import type { SettingsPage } from "../settings/useSettingsPage";
import { layersOf, type Layers } from "./backStack";
import type { LayerKey } from "./layerStack";
import { mapSceneOf, restoreMapScene, type SceneSetters, type SceneSource } from "./mapBackScenes";
import { mapOpenLayers } from "./mapLayers";
import { REPLACED_BY, type PanelFlags } from "./panelExclusivity";
import { phoneTopicLayer } from "./phoneState";
import { useLayerBack, type LayerBack } from "./useLayerBack";

export type MapLayerBackInput = SceneSource &
  SceneSetters & {
    authPromptOpen: boolean;
    backToPlacement: () => void;
    clearSearch: () => void;
    closeChat: () => void;
    closeSpotGroup: () => void;
    countryReturn: unknown;
    closeFeedback: () => void;
    closeMessages: () => void;
    closeProfileEditor: () => void;
    closeReplies: () => void;
    closeReport: () => void;
    closeSavedSpots: () => void;
    closeSpotDetail: () => void;
    closeTopicHub: () => void;
    composer: boolean;
    editingSpot: SpotWithMetrics | null;
    feedSheetLevel: FeedSheetLevel;
    feedbackOpen: boolean;
    legalGateOpen: boolean;
    legalOpen: boolean;
    messagesOpen: boolean;
    notificationsOpen: boolean;
    onCloseAuthPrompt?: () => void;
    placing: boolean;
    profileEditorOpen: boolean;
    profileOpen: boolean;
    replying: SpotWithMetrics | null;
    returnToCountry: () => void;
    reportDraft: ReportDraft | null;
    requestDiscardComposer: () => void;
    savedSpotsOpen: boolean;
    searchExpanded: boolean;
    setLegalGateOpen: (open: boolean) => void;
    setLegalOpen: (open: boolean) => void;
    settingsOpen: boolean;
    settingsPage: SettingsPage;
    setSettingsPage: (page: SettingsPage) => void;
    spotGroup: unknown;
    snapFeedSheet: (level: FeedSheetLevel) => void;
  };

const flagsOf = (c: MapLayerBackInput): PanelFlags => ({
  spot: !!c.selected,
  composer: c.composer || c.placing,
  settings: c.settingsOpen,
  notifications: c.notificationsOpen,
  messages: c.messagesOpen,
  saved: c.savedSpotsOpen,
  profile: c.profileOpen,
  editor: c.profileEditorOpen,
  feedback: c.feedbackOpen,
  report: !!c.reportDraft,
  legal: c.legalOpen,
});

const closersOf = (c: MapLayerBackInput): Record<LayerKey, () => void> => ({
  country: c.returnToCountry,
  list: () => c.snapFeedSheet("peek"),
  topic: c.closeTopicHub,
  group: c.closeSpotGroup,
  search: c.clearSearch,
  placing: c.requestDiscardComposer,
  composer: () => {
    Keyboard.dismiss();
    if (c.editingSpot) c.requestDiscardComposer();
    else c.backToPlacement();
  },
  replies: c.closeReplies,
  // The shrink and what floats over the map start on the UI thread before
  // React renders the post closed.
  post: () => {
    postBack.start();
    postCover.value = 0;
    c.closeSpotDetail();
  },
  profile: () => c.setProfileOpen(false),
  settings: () => c.setSettingsOpen(false),
  settingsPage: () => c.setSettingsPage("main"),
  messages: c.closeMessages,
  chat: c.closeChat,
  notifications: () => c.setNotificationsOpen(false),
  saved: c.closeSavedSpots,
  editor: c.closeProfileEditor,
  legal: () => c.setLegalOpen(false),
  legalGate: () => c.setLegalGateOpen(false),
  authPrompt: () => c.onCloseAuthPrompt?.(),
  feedback: c.closeFeedback,
  report: c.closeReport,
});

// The map screen's Back: hardware Back and the header back arrows close the
// top layer, one per press, and Back on the bare map state leaves the app.
export function useMapLayerBack(c: MapLayerBackInput): LayerBack {
  const previousFlags = useRef<PanelFlags>({});
  const flags = flagsOf(c);
  const phoneTopic = phoneTopicLayer({ wide: false, activeHubId: c.activeHubId });
  const layers: Layers = layersOf({ selected: c.selected, viewingProfile: c.viewingProfile, phoneTopic }, flags, previousFlags.current);
  previousFlags.current = flags;
  return useLayerBack({
    open: mapOpenLayers({
      authPromptOpen: c.authPromptOpen,
      chatOpen: !!c.chatPerson,
      composer: c.composer,
      countryReturn: !!c.countryReturn,
      editingSpot: !!c.editingSpot,
      feedbackOpen: c.feedbackOpen,
      groupOpen: !!c.spotGroup,
      legalGateOpen: c.legalGateOpen,
      legalOpen: c.legalOpen,
      listOpen: c.feedSheetLevel === "full",
      messagesOpen: c.messagesOpen,
      notificationsOpen: c.notificationsOpen,
      placing: c.placing,
      postOpen: !!c.selected,
      profileEditorOpen: c.profileEditorOpen,
      profileOpen: c.profileOpen,
      repliesOpen: !!c.replying,
      reportOpen: !!c.reportDraft,
      savedSpotsOpen: c.savedSpotsOpen,
      searchExpanded: c.searchExpanded,
      settingsOpen: c.settingsOpen,
      settingsPageOpen: c.settingsPage !== "main",
      topicOpen: phoneTopic !== null,
    }),
    closers: closersOf(c),
    layers,
    sceneOf: (shown) => mapSceneOf(c, shown),
    restore: (scene) => restoreMapScene(c, scene),
    reset: !!flags.composer,
  });
}
