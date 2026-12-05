import { useEffect, useRef, useState } from "react";
import type { ErrorEvent, Map as MaplibreMap } from "maplibre-gl";

import type { PanelTheme } from "../../shell/usePanelTheme";
import { createPanelMap, loadPanelStyle } from "./mapSetup";

// unsupported: no WebGL2. offline: no style source answered. tilesFailed:
// the style loaded but tiles do not (for example a CORS refusal).
export type MapStatus = "loading" | "ready" | "unsupported" | "offline" | "tilesFailed";

// One map for the page's lifetime; a theme change swaps only its style.
export function usePlacesMap(theme: PanelTheme) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MaplibreMap | null>(null);
  const [status, setStatus] = useState<MapStatus>("loading");
  // The first theme only picks the placeholder background; the effect below swaps styles.
  const firstTheme = useRef(theme);

  useEffect(() => {
    if (!container.current) return;
    let created: MaplibreMap;
    try {
      created = createPanelMap(container.current, firstTheme.current);
    } catch {
      setStatus("unsupported");
      return;
    }
    setMap(created);
    created.on("error", (event: ErrorEvent & { sourceId?: string; tile?: unknown }) => {
      if (event.sourceId || event.tile) setStatus((current) => (current === "ready" ? "tilesFailed" : current));
    });
    return () => {
      created.remove();
      setMap(null);
    };
  }, []);

  useEffect(() => {
    if (!map) return;
    let current = true;
    void loadPanelStyle(theme).then(({ style, offline }) => {
      if (!current) return;
      map.setStyle(style);
      setStatus(offline ? "offline" : "ready");
    });
    return () => {
      current = false;
    };
  }, [map, theme]);

  return { container, map, status };
}
