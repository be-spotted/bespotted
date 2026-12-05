import { useEffect, useRef, useState } from "react";
import { useWindowDimensions } from "react-native";

import { settingsPageAfterRestart, settingsReturn } from "./settingsReturn";

// The settings sub-pages, as on the web (webapp useMapState settingsPage).
export type SettingsPage = "main" | "privacy";

// Which settings page shows. Closing Settings starts it over on the main page;
// a new system font size, which starts the whole screen again, opens the same
// page again.
export function useSettingsPage(settingsOpen: boolean, setSettingsOpen: (open: boolean) => void) {
  const { fontScale } = useWindowDimensions();
  const [settingsPage, setSettingsPage] = useState<SettingsPage>("main");
  const [left] = useState(settingsReturn.left);
  const [startedAt] = useState(Date.now);
  const returned = useRef(false);
  const openedAt = useRef<number | null>(null);
  useEffect(() => {
    if (!settingsOpen) setSettingsPage("main");
  }, [settingsOpen]);
  useEffect(() => {
    if (!settingsOpen) openedAt.current = null;
    else openedAt.current ??= fontScale;
    settingsReturn.keep(openedAt.current === null ? null : { page: settingsPage, fontScale: openedAt.current });
  }, [fontScale, settingsOpen, settingsPage]);
  useEffect(() => {
    const page = returned.current ? null : settingsPageAfterRestart(left, fontScale, Date.now() - startedAt);
    if (!page) return;
    returned.current = true;
    setSettingsPage(page);
    setSettingsOpen(true);
  }, [fontScale, left, setSettingsOpen, startedAt]);
  return { settingsPage, setSettingsPage };
}
