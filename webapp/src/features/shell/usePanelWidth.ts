import { useCallback, useEffect, useState } from "react";

const STORE = "bespotted.web.panelWidth";
export const PANEL_DEFAULT = 440;
export const PANEL_MIN = 360;
const MAP_MIN = 360;
// The panel never takes more than half of the space, so the map stays in view.
const MAX_SHARE = 0.5;

// Mirrors --bs-rail-width in tokens.css.
const RAIL_WIDTH = 108;

const readStored = () => {
  try {
    const value = Number(window.localStorage.getItem(STORE));
    return Number.isFinite(value) && value > 0 ? value : PANEL_DEFAULT;
  } catch {
    return PANEL_DEFAULT;
  }
};

export type PanelWidth = {
  width: number;
  min: number;
  max: number;
  expanded: boolean;
  canExpand: boolean;
  toggleWidth: number;
  resize: (next: number) => void;
  commit: () => void;
  reset: () => void;
  toggle: () => void;
};

// Width of the right panel on wide web. The stored value is what the user
// picked; the applied width is clamped so the map keeps a usable strip.
export function usePanelWidth(): PanelWidth {
  const [preferred, setPreferred] = useState(readStored);
  const [viewport, setViewport] = useState(() => window.innerWidth);

  useEffect(() => {
    const onResize = () => setViewport(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const available = viewport - RAIL_WIDTH;
  const max = Math.max(PANEL_MIN, Math.min(available - MAP_MIN, available * MAX_SHARE));
  const clamp = useCallback((value: number) => Math.round(Math.min(max, Math.max(PANEL_MIN, value))), [max]);
  const width = clamp(preferred);
  const expandedWidth = clamp(Math.max(560, available * MAX_SHARE));
  const canExpand = expandedWidth > clamp(PANEL_DEFAULT) + 40;
  const expanded = canExpand && width >= expandedWidth - 40;

  const store = useCallback((value: number) => {
    try {
      window.localStorage.setItem(STORE, String(value));
    } catch {}
  }, []);

  const resize = useCallback((next: number) => setPreferred(clamp(next)), [clamp]);
  const commit = useCallback(() => store(width), [store, width]);
  const set = useCallback(
    (value: number) => {
      setPreferred(value);
      store(value);
    },
    [store],
  );
  const reset = useCallback(() => set(PANEL_DEFAULT), [set]);
  const toggleWidth = expanded ? clamp(PANEL_DEFAULT) : expandedWidth;
  const toggle = useCallback(() => set(toggleWidth), [set, toggleWidth]);

  return { width, min: PANEL_MIN, max, expanded, canExpand, toggleWidth, resize, commit, reset, toggle };
}
