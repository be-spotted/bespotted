import type { SettingsPage } from "./useSettingsPage";

export type OpenSettings = { page: SettingsPage; fontScale: number };

// How soon after the screen starts a font size that differs means it started
// because of it.
const RESTART_MS = 5000;

let open: OpenSettings | null = null;

// The Settings page that is open, kept outside the screen: Android builds the
// whole screen again when the system font size changes.
export const settingsReturn = {
  keep: (next: OpenSettings | null) => {
    open = next;
  },
  // What the screen before this one left open.
  left: () => open,
};

// The page to open again, or null. A screen that starts for another reason (a
// sign-out) has the font size it had, and the old tree may hear of a new size
// before it goes, so both the size and the moment count.
export const settingsPageAfterRestart = (left: OpenSettings | null, fontScale: number, aliveMs: number): SettingsPage | null =>
  left && left.fontScale !== fontScale && aliveMs < RESTART_MS ? left.page : null;
