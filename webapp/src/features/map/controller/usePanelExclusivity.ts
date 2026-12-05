import { usePanelStack } from "@shared/features/map/navigation/usePanelStack";

import { REPLACED_BY, closePanelKeys, type PanelFlags } from "@shared/features/map/navigation/panelExclusivity";
import type { MapCtx } from "./useTrustPanelsWeb";

export type ExclusivityCtx = Pick<
  MapCtx,
  | "selected"
  | "composer"
  | "settingsOpen"
  | "notificationsOpen"
  | "messagesOpen"
  | "savedSpotsOpen"
  | "profileOpen"
  | "profileEditorOpen"
  | "feedbackOpen"
  | "reportDraft"
  | "legalOpen"
  | "spotOpenRequest"
  | "isDraftDirty"
>;

export const flagsOf = (c: ExclusivityCtx): PanelFlags => ({
  spot: !!c.selected,
  composer: !!c.composer,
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

// Keeps the right panel to a single stack. The map and search stay clickable
// while a sheet is docked in the right panel on wide screens, so a spot can be
// opened under any of them.
export function usePanelExclusivity(c: MapCtx) {
  usePanelStack(flagsOf(c), (keys) => closePanelKeys(c, keys), REPLACED_BY);
}
