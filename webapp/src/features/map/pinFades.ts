import type { Map as MaplibreMap } from "maplibre-gl";

import { SPOT_SOURCE_ID } from "./mapLayers";

const FADE_MS = 320;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

type Fade = { from: number; to: number; value: number; startedAt: number };

// How much of each marker shows while one is open, as feature state: changing a
// data-driven paint value would reload the whole source on every hover.
export const createPinFades = (map: MaplibreMap) => {
  const fades = new Map<number, Fade>();
  let levels = new Map<number, number>();
  let jumps = new Set<number>();
  let frame = 0;

  const write = (id: number, shown: number) => {
    if (map.getSource(SPOT_SOURCE_ID)) {
      map.setFeatureState({ source: SPOT_SOURCE_ID, id }, { shown });
    }
  };

  const step = (now: number) => {
    frame = 0;
    for (const [id, fade] of fades) {
      const share = Math.min(1, (now - fade.startedAt) / FADE_MS);
      fade.value = fade.from + (fade.to - fade.from) * easeOut(share);
      write(id, fade.value);
      if (share === 1) fades.delete(id);
    }
    if (fades.size) frame = requestAnimationFrame(step);
  };

  const fadeTo = (id: number, to: number, from: number) => {
    const current = fades.get(id);
    if (current?.to === to) return;
    fades.set(id, { from: current?.value ?? from, to, value: from, startedAt: performance.now() });
    if (!frame) frame = requestAnimationFrame(step);
  };

  const jump = (id: number, to: number) => {
    fades.delete(id);
    write(id, to);
  };

  return {
    // Markers left out go back to fully shown. Those in `instant`, and those
    // leaving it, change at once instead of fading.
    setLevels: (next: Map<number, number>, instant = new Set<number>()) => {
      const move = (id: number, to: number, before: number) => {
        if (instant.has(id) || jumps.has(id)) {
          if (before !== to || fades.has(id)) jump(id, to);
        } else if (before !== to) fadeTo(id, to, before);
      };
      for (const [id, level] of next) move(id, level, levels.get(id) ?? 1);
      for (const [id, before] of levels) if (!next.has(id)) move(id, 1, before);
      levels = next;
      jumps = instant;
    },
    // The style reload that calls this also dropped every marker's state.
    forget: () => {
      fades.clear();
      levels = new Map();
      jumps = new Set();
    },
    stop: () => {
      cancelAnimationFrame(frame);
      frame = 0;
      for (const id of levels.keys()) write(id, 1);
      for (const id of fades.keys()) write(id, 1);
      fades.clear();
      levels = new Map();
      jumps = new Set();
    },
  };
};
