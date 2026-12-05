import { useEffect, useRef } from "react";

import { Keyboard } from "../../../../shims/react-native";
import { phoneRootBack } from "@shared/features/map/navigation/phoneState";
import type { MapCtx } from "./useTrustPanelsWeb";

export const escapeHandlerFor = (c: MapCtx): (() => void) | null => {
  // A report is opened from a spot or profile and sits on top of it.
  if (c.reportDraft) return c.closeReport;
  if (c.feedbackOpen) return c.closeFeedback;
  if (c.authPromptOpen) return () => c.onCloseAuthPrompt?.();
  if (c.legalGateOpen) return () => c.setLegalGateOpen(false);
  if (c.legalOpen) return () => c.setLegalOpen(false);
  if (c.profileEditorOpen) return c.closeProfileEditor;
  if (c.savedSpotsOpen) return c.closeSavedSpots;
  if (c.notificationsOpen) return () => c.setNotificationsOpen(false);
  // Back from a chat lands on the list of conversations.
  if (c.messagesOpen) return c.chatPerson ? c.closeChat : c.closeMessages;
  if (c.settingsOpen && c.settingsPage !== "main") return () => c.setSettingsPage("main");
  if (c.settingsOpen) return () => c.setSettingsOpen(false);
  if (c.profileOpen) return () => c.setProfileOpen(false);
  if (c.selected) return c.closeSpotDetail;
  if (c.replying) return c.closeReplies;
  if (c.composer) {
    // On a phone the sheet is lowered while the pin is moved; back raises it.
    if (c.composerDocked && c.composerLevel === "peek") return c.raiseComposer;
    if (c.composerOption) return () => c.setComposerOption(null);
    return () => {
      Keyboard.dismiss();
      c.requestDiscardComposer();
    };
  }
  if (c.searchExpanded) return c.clearSearch;
  if (c.spotGroup) return c.closeSpotGroup;
  // A topic list has its own close; from search, back takes that close too.
  if (c.searchListReturn === "topic") return c.closeTopicHub;
  const root = phoneRootBack(c);
  if (root === "topic") return c.closeTopicHub;
  if (root === "list") return () => c.showFeedLevel("peek");
  // A city opened from the country level goes back to the whole country.
  if (c.countryReturn) return c.returnToCountry;
  return null;
};

// Escape walks the same chain as the Android hardware back button
// (useHardwareBackChain plus the trust panels listener).
export function useEscapeChain(c: MapCtx) {
  const ctxRef = useRef(c);
  ctxRef.current = c;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const handler = escapeHandlerFor(ctxRef.current);
      if (!handler) return;
      event.preventDefault();
      ctxRef.current.navigateBack(handler);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
