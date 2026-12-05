export type PanelKey =
  | "spot"
  | "composer"
  | "settings"
  | "notifications"
  | "messages"
  | "saved"
  | "profile"
  | "editor"
  | "feedback"
  | "report"
  | "legal";

export const PANEL_KEYS: PanelKey[] = [
  "spot",
  "composer",
  "settings",
  "notifications",
  "messages",
  "saved",
  "profile",
  "editor",
  "feedback",
  "report",
  "legal",
];

// A platform leaves out the panels it does not have. A spot counts as newly
// opened when another spot replaces it or the open spot is asked for again
// (spotRequest counts openSpotDetail calls), and a dirty draft is never
// discarded.
export type PanelState = Partial<Record<PanelKey, boolean>> & {
  spotId?: string | null;
  spotRequest?: number;
  draftDirty?: boolean;
};

export type ReplacedBy = Partial<Record<PanelKey, PanelKey[]>>;

// Spot detail and the composer are the lowest layers of PortalHost on both
// platforms, so every panel left open when one of them opens would hide it.
// The legal gate, auth prompt, onboarding and consent are modals, not panels.
const ABOVE_SPOT_AND_COMPOSER: PanelKey[] = [
  "settings",
  "notifications",
  "messages",
  "saved",
  "profile",
  "editor",
  "feedback",
  "report",
  "legal",
];

// A spot opened over the composer sits on top of it, so a draft with changes
// stays below the spot and back returns to it. An untouched draft closes.
export const OPENING_CLOSES: ReplacedBy = {
  spot: [...ABOVE_SPOT_AND_COMPOSER, "composer"],
  composer: [...ABOVE_SPOT_AND_COMPOSER, "spot"],
};

const spotChanged = (previous: PanelState, next: PanelState) =>
  (previous.spotId ?? null) !== (next.spotId ?? null) ||
  (previous.spotRequest ?? 0) !== (next.spotRequest ?? 0);

const opened = (previous: PanelState, next: PanelState, key: PanelKey) =>
  !!next[key] && (!previous[key] || (key === "spot" && spotChanged(previous, next)));

// Panels to close after `next` became the open set, because a panel that was
// not open in `previous` now covers them, or must not be covered by them.
export const panelsToClose = (
  previous: PanelState,
  next: PanelState,
  replacedBy: ReplacedBy = OPENING_CLOSES,
): PanelKey[] => {
  const openedKeys = PANEL_KEYS.filter((key) => opened(previous, next, key));
  const stale = new Set<PanelKey>();
  for (const key of openedKeys) {
    for (const other of replacedBy[key] ?? []) {
      if (!next[other] || openedKeys.includes(other)) continue;
      if (other === "composer" && next.draftDirty) continue;
      stale.add(other);
    }
  }
  return [...stale];
};

// Plain setters, not the close handlers: closeSavedSpots reopens the profile
// when Saved was opened from it, and a replaced panel must stay closed.
export type PanelClosers = {
  setProfileEditorOpen: (open: boolean) => void;
  setSavedSpotsOpen: (open: boolean) => void;
  setNotificationsOpen: (open: boolean) => void;
  setMessagesOpen?: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setProfileOpen: (open: boolean) => void;
  closeSpotDetail?: () => void;
  closeFeedback?: () => void;
  closeReport?: () => void;
  setLegalOpen?: (open: boolean) => void;
  requestDiscardComposer?: () => void;
};

export const closePanelKeys = (closers: PanelClosers, keys: PanelKey[]) => {
  for (const key of keys) {
    if (key === "editor") closers.setProfileEditorOpen(false);
    else if (key === "saved") closers.setSavedSpotsOpen(false);
    else if (key === "notifications") closers.setNotificationsOpen(false);
    else if (key === "messages") closers.setMessagesOpen?.(false);
    else if (key === "settings") closers.setSettingsOpen(false);
    else if (key === "profile") closers.setProfileOpen(false);
    else if (key === "feedback") closers.closeFeedback?.();
    else if (key === "report") closers.closeReport?.();
    else if (key === "legal") closers.setLegalOpen?.(false);
    else if (key === "composer") closers.requestDiscardComposer?.();
    else closers.closeSpotDetail?.();
  }
};
