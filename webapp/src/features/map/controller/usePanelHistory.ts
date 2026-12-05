import { useEffect, useRef } from "react";

import { bindMapLayers } from "../../../lib/backHistory";
import { spotIdFromDeepLink } from "../../../lib/config";
import { panelHistoryDepth } from "@shared/features/map/navigation/panelHistoryDepth";
import { escapeHandlerFor } from "./useEscapeChain";
import type { MapCtx } from "./useTrustPanelsWeb";

const ROOT_PATH = "/";

// The address a link opened the app with. The post loads after the first
// render; meanwhile it counts as open, so a reload on its own entry stays
// there. A post that never loads (gone, offline) stops counting after a while.
let openedWith: string | null = spotIdFromDeepLink(window.location.href) ? window.location.href : null;
const LINK_WAIT_MS = 10000;
const linkWaitEnds = performance.now() + LINK_WAIT_MS;

// A post from a link that did not open (gone, offline): its address goes, in
// place and with no new entry, so a reload shows the map and not the notice.
export function dropFailedLink(spotId: string) {
  if (openedWith && spotIdFromDeepLink(openedWith) === spotId) openedWith = null;
  if (spotIdFromDeepLink(window.location.href) === spotId) {
    window.history.replaceState(window.history.state, "", ROOT_PATH);
  }
}

// Browser and system Back walk the same chain as Escape, one layer per press,
// through the one history owner (lib/backHistory.ts).
//
// A post opened from a link (/spots/<id>) keeps that address only on its own
// history entry: once it is closed or replaced, the address is the plain map,
// so a reload does not open it again.
export function usePanelHistory(c: MapCtx) {
  const ctxRef = useRef(c);
  ctxRef.current = c;
  const depth = panelHistoryDepth(c);
  const selectedId = c.selected?.id ?? null;
  const linked = useRef<{ id: string; href: string } | null>(null);
  const waiting = openedWith !== null && selectedId === null && performance.now() < linkWaitEnds;

  useEffect(() => {
    const bind = (pending: boolean) =>
      bindMapLayers({
        depth: depth + (pending ? 1 : 0),
        close: () => {
          const current = ctxRef.current;
          const handler = escapeHandlerFor(current);
          if (handler) current.navigateBack(handler);
        },
        link: () => linked.current?.href ?? null,
      });
    bind(waiting);
    if (!waiting) return;
    const timer = setTimeout(() => bind(false), linkWaitEnds - performance.now());
    return () => clearTimeout(timer);
  }, [depth, waiting]);

  useEffect(() => () => bindMapLayers(null), []);

  useEffect(() => {
    const href = [window.location.href, openedWith].find((link) => link && spotIdFromDeepLink(link) === selectedId);
    if (selectedId !== null && href) {
      linked.current = { id: selectedId, href };
      openedWith = null;
      return;
    }
    if (!linked.current || linked.current.id === selectedId) return;
    linked.current = null;
    if (spotIdFromDeepLink(window.location.href)) {
      window.history.replaceState(window.history.state, "", ROOT_PATH);
    }
  }, [selectedId]);
}
