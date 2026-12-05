import type { FeedLevel } from "../feed/sheetStops";

import { phoneTopicLayer } from "./phoneState";

// The map state Back can step through. Most fields only count when set, so
// their web types are not needed here.
type DepthCtx = {
  activeHubId: string;
  authPromptOpen?: boolean;
  backDepth: number;
  chatPerson: unknown;
  composer: boolean;
  composerDocked: boolean;
  composerLevel: string;
  composerOption: unknown;
  countryReturn: unknown;
  feedSheetLevel: FeedLevel;
  feedbackOpen: boolean;
  legalGateOpen: boolean;
  legalOpen: boolean;
  messagesOpen: boolean;
  notificationsOpen: boolean;
  profileEditorOpen: boolean;
  profileOpen: boolean;
  replying: unknown;
  reportDraft: unknown;
  savedSpotsOpen: boolean;
  searchExpanded: boolean;
  searchListReturn: unknown;
  selected: unknown;
  settingsOpen: boolean;
  settingsPage: string;
  spotGroup: unknown;
  wide: boolean;
};

// How many Back presses the map needs before it is at its root: one per step
// of the Escape chain (escapeHandlerFor) plus the views the back stack holds.
// A step that closes two of these at once (a group that raised the list)
// counts twice, which costs nothing: one tap pushes one history entry.
export function panelHistoryDepth(c: DepthCtx): number {
  const steps = [
    !!c.reportDraft,
    c.feedbackOpen,
    c.authPromptOpen,
    c.legalGateOpen,
    c.legalOpen,
    c.profileEditorOpen,
    c.savedSpotsOpen,
    c.notificationsOpen,
    c.messagesOpen,
    c.messagesOpen && !!c.chatPerson,
    c.settingsOpen,
    c.settingsOpen && c.settingsPage !== "main",
    c.profileOpen,
    !!c.selected,
    c.replying,
    !!c.composer,
    !!c.composer && !!c.composerOption,
    !!c.composer && c.composerDocked && c.composerLevel === "peek",
    // The desktop search is a dropdown that Back does not close.
    !c.wide && c.searchExpanded,
    !!c.spotGroup,
    !!c.searchListReturn,
    phoneTopicLayer(c) !== null,
    !c.wide && c.feedSheetLevel === "full",
    !!c.countryReturn,
  ];
  return c.backDepth + steps.filter(Boolean).length;
}
