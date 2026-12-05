import { useEffect, useRef } from "react";
import type React from "react";

import type { SpotWithMetrics } from "@shared/app/types";

import { revealInList } from "./listReveal";
import { useSpotHoverSource, useSpotHoverStore } from "./spotHover";

// Wait for the mouse to rest on a map dot before the list moves to its row.
const SCROLL_DELAY_MS = 250;

// A post row that rings its spot on the map while the mouse is over it, and
// lights up and scrolls into view while its spot is hovered on the map.
export function useSpotRowHover(item: SpotWithMetrics) {
  const store = useSpotHoverStore();
  const source = useSpotHoverSource(item.id);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    if (source !== "map") return;
    let frame = 0;
    const row = ref.current;
    // Scrolling to a row near the end loads more posts, which can land above it.
    const rows = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => row && revealInList(row));
    });
    const timer = setTimeout(() => {
      if (!row?.parentElement) return;
      revealInList(row);
      rows.observe(row.parentElement, { childList: true });
    }, SCROLL_DELAY_MS);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      rows.disconnect();
    };
  }, [source]);

  useEffect(() => () => store?.release(item.id, "feed"), [item.id, store]);

  const onPointerEnter = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse" || !store) return;
    store.set({ id: item.id, source: "feed", coordinate: [item.longitude, item.latitude] });
  };
  const onPointerLeave = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType === "mouse") store?.release(item.id, "feed");
  };

  return { ref, source, onPointerEnter, onPointerLeave };
}
