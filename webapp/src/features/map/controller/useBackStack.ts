import { useCallback, useEffect, useRef, useState } from "react";

import { NO_LAYERS, layersOf, nextBackStack, sameLayers, type Layers } from "@shared/features/map/navigation/backStack";
import { phoneTopicLayer } from "@shared/features/map/navigation/phoneState";

import { markGoingBack } from "../../../ui/tapOrigin";
import {
  applySheetScroll,
  keepsOwnScroll,
  readSheetScroll,
  restoreScene,
  sceneOf,
  type SceneCtx,
  type WebScene,
} from "./backScenes";
import type { PanelFlags } from "@shared/features/map/navigation/panelExclusivity";
import { flagsOf, type ExclusivityCtx } from "./usePanelExclusivity";
import type { MapCtx } from "./useTrustPanelsWeb";

export type BackNav = {
  // How many views back returns through before the map; browser Back stays
  // armed while it is above zero.
  backDepth: number;
  // Runs a close as a back action, so the view it was opened from comes back.
  navigateBack: (close: () => void) => void;
  // A fresh start: the rail, the logo and the composer forget the way back.
  resetBackStack: () => void;
  // A search result is about to open a panel: back from it shows this query.
  rememberSearchPick: (query: string) => void;
};

type BackCtx = SceneCtx & ExclusivityCtx & Pick<MapCtx, "wide">;

// The way back through the right panel. Opening a view over another one
// remembers the one it replaced, and a back action that leaves nothing of the
// newer view shows the remembered one again, in the state it was left.
export function useBackStack(c: BackCtx): BackNav {
  const flags = flagsOf(c);
  const previousFlags = useRef<PanelFlags>(flags);
  const previousLayers = useRef<Layers>(NO_LAYERS);
  const phoneTopic = phoneTopicLayer(c);
  const layers = layersOf({ selected: c.selected, viewingProfile: c.viewingProfile, phoneTopic }, flags, previousFlags.current);
  // Read before this render reaches the page: the list being replaced is still there.
  const scrollBefore = useRef(0);
  if (!sameLayers(layers, previousLayers.current)) scrollBefore.current = readSheetScroll();
  const previousScene = useRef<WebScene>(sceneOf(c, NO_LAYERS, 0));
  const stack = useRef<WebScene[]>([]);
  const backIntent = useRef(false);
  const resetIntent = useRef(false);
  const searchPick = useRef<string | null>(null);
  const restoring = useRef(false);
  const [backDepth, setBackDepth] = useState(0);
  const [, setTick] = useState(0);
  const latest = useRef(c);
  latest.current = c;

  useEffect(() => {
    const search = searchPick.current;
    const transition = {
      previous: previousLayers.current,
      next: layers,
      back: backIntent.current,
      reset: resetIntent.current || (!!c.composer && !previousFlags.current.composer),
      search: search !== null,
    };
    backIntent.current = false;
    resetIntent.current = false;
    searchPick.current = null;
    previousFlags.current = flags;
    previousLayers.current = layers;
    if (restoring.current) restoring.current = false;
    else {
      const shown = previousScene.current;
      const scene = { ...shown, scrollTop: keepsOwnScroll(shown) ? 0 : scrollBefore.current, search };
      const result = nextBackStack(stack.current, transition, scene);
      stack.current = result.stack;
      setBackDepth(result.stack.length);
      if (result.restore) {
        restoring.current = true;
        restoreScene(latest.current, result.restore);
        applySheetScroll(result.restore.scrollTop);
      }
    }
    previousScene.current = sceneOf(c, layers, 0);
  });

  const navigateBack = useCallback((close: () => void) => {
    backIntent.current = true;
    markGoingBack();
    close();
    setTick((tick) => tick + 1);
  }, []);

  const resetBackStack = useCallback(() => {
    resetIntent.current = true;
    stack.current = [];
    setBackDepth(0);
    setTick((tick) => tick + 1);
  }, []);

  const rememberSearchPick = useCallback((query: string) => {
    searchPick.current = query;
  }, []);

  return { backDepth, navigateBack, rememberSearchPick, resetBackStack };
}
