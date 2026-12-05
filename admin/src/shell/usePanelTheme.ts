import { useEffect, useState } from "react";

export type PanelTheme = "dark" | "light";

const read = (): PanelTheme => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

// The boot script in index.html keeps html[data-theme] in step with the
// system: "oled" (black) or "light". The map has a dark and a light style.
export function usePanelTheme(): PanelTheme {
  const [theme, setTheme] = useState(read);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(read()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  return theme;
}
