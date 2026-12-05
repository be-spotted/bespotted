import {
  OPENING_CLOSES,
  PANEL_KEYS,
  closePanelKeys,
  panelsToClose as stackPanelsToClose,
  type PanelClosers,
  type PanelKey,
  type PanelState,
} from "./panelStack";

export { PANEL_KEYS, closePanelKeys, type PanelClosers, type PanelKey };

export type PanelFlags = PanelState;

// What a newly opened panel replaces. A spot or the composer closes every
// panel above it (shared with the app). A profile opened over a spot keeps the
// spot below it, so Escape and back return to the spot. The edit form sits on
// top of the profile it edits. A report opened from a spot sits on top of it.
export const REPLACED_BY: Record<PanelKey, PanelKey[]> = {
  spot: OPENING_CLOSES.spot ?? [],
  composer: OPENING_CLOSES.composer ?? [],
  settings: ["spot", "notifications", "messages", "saved", "profile", "editor"],
  notifications: ["spot", "settings", "messages", "saved", "profile", "editor"],
  messages: ["spot", "settings", "notifications", "saved", "profile", "editor"],
  saved: ["spot", "settings", "notifications", "messages", "profile", "editor"],
  profile: ["settings", "notifications", "messages", "saved", "editor"],
  editor: ["settings", "notifications", "messages", "saved"],
  feedback: [],
  report: [],
  legal: [],
};

export const panelsToClose = (previous: PanelFlags, next: PanelFlags): PanelKey[] =>
  stackPanelsToClose(previous, next, REPLACED_BY);

// A push click may ask for the same URL again. An entry of the app's own back
// history (lib/backHistory.ts) never opens a post: Back or Forward onto a
// post's entry after it was closed must not bring it back.
export const popstateOpensDeepLink = (previousHref: string, href: string, state: unknown) => {
  const fields = state as { bespottedPush?: boolean; bespottedBack?: unknown } | null;
  if (fields?.bespottedPush === true) return true;
  return href !== previousHref && fields?.bespottedBack === undefined;
};
