import type { SpotWithMetrics } from "../../../app/types";
import type { ReportDraft } from "../../moderation/reportDraft";
import { REPLACED_BY } from "./panelExclusivity";
import { closePanelKeys, type PanelState } from "./panelStack";
import { usePanelStack } from "./usePanelStack";

export type MapPanelStackInput = {
  closeFeedback: () => void;
  closeReport: () => void;
  composer: boolean;
  feedbackOpen: boolean;
  isDraftDirty: boolean;
  legalOpen: boolean;
  messagesOpen: boolean;
  notificationsOpen: boolean;
  placing: boolean;
  profileEditorOpen: boolean;
  profileOpen: boolean;
  reportDraft: ReportDraft | null;
  requestDiscardComposer: () => void;
  savedSpotsOpen: boolean;
  selected: SpotWithMetrics | null;
  setLegalOpen: (open: boolean) => void;
  setMessagesOpen: (open: boolean) => void;
  setNotificationsOpen: (open: boolean) => void;
  setProfileEditorOpen: (open: boolean) => void;
  setProfileOpen: (open: boolean) => void;
  setReplying: (spot: SpotWithMetrics | null) => void;
  setSavedSpotsOpen: (open: boolean) => void;
  setSelected: (spot: SpotWithMetrics | null) => void;
  setSettingsOpen: (open: boolean) => void;
  settingsOpen: boolean;
  spotOpenRequest: number;
};

const stateOf = (c: MapPanelStackInput): PanelState => ({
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
  spotId: c.selected?.id ?? null,
  spotRequest: c.spotOpenRequest,
  draftDirty: c.isDraftDirty,
});

// The web's table of what a newly opened panel replaces, so the view it
// replaced comes back on Back (useMapLayerBack). The spot is closed with plain
// setters: closeSpotDetail would raise the feed sheet that startPlacing just
// lowered to free the map for the pin.
export function useMapPanelStack(c: MapPanelStackInput) {
  usePanelStack(stateOf(c), (keys) =>
    closePanelKeys(
      {
        ...c,
        closeSpotDetail: () => {
          c.setSelected(null);
          c.setReplying(null);
        },
      },
      keys,
    ),
    REPLACED_BY,
  );
}
