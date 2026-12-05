import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler } from "react-native";

import { NO_LAYERS, sameLayers, type BackScene, type Layers } from "./backStack";
import { layerBackStep, topLayer, type LayerKey, type OpenLayers } from "./layerStack";

export type LayerBack = {
  // Closes the top layer as a back action: hardware Back and every header
  // back arrow. False when the map state is bare, where Back leaves the app.
  goBack: () => boolean;
  // A fresh start (a new post, "show on map"): the views under the current
  // one are forgotten.
  resetBackStack: () => void;
};

export type LayerBackInput<S extends BackScene> = {
  open: OpenLayers;
  closers: Readonly<Record<LayerKey, () => void>>;
  // The post, sheet and topic shown, as the shared back stack sees them.
  layers: Layers;
  sceneOf: (layers: Layers) => S;
  restore: (scene: S) => void;
  // While the composer is open the way back starts over.
  reset: boolean;
};

// One Back step per layer. Layers are derived from what is open, so a layer
// opened from anywhere (a tap, a push notification, a link) is closed by
// Back. A view that a newer one replaced is remembered by the shared back
// stack and shown again when Back leaves nothing of the newer one.
export function useLayerBack<S extends BackScene>(c: LayerBackInput<S>): LayerBack {
  const latest = useRef(c);
  latest.current = c;
  const previousLayers = useRef<Layers>(NO_LAYERS);
  const previousScene = useRef<S>(c.sceneOf(NO_LAYERS));
  const stack = useRef<S[]>([]);
  const backIntent = useRef(false);
  const resetIntent = useRef(false);
  const restoring = useRef(false);
  const [, setTick] = useState(0);

  const { layers } = c;
  useEffect(() => {
    const transition = {
      previous: previousLayers.current,
      next: layers,
      back: backIntent.current,
      reset: resetIntent.current || latest.current.reset,
    };
    backIntent.current = false;
    resetIntent.current = false;
    if (restoring.current) restoring.current = false;
    else if (!sameLayers(transition.previous, transition.next) || transition.reset) {
      const result = layerBackStep(stack.current, transition, previousScene.current);
      stack.current = result.stack;
      if (result.restore) {
        restoring.current = true;
        latest.current.restore(result.restore);
      }
    }
    previousLayers.current = layers;
    previousScene.current = latest.current.sceneOf(layers);
  });

  const goBack = useCallback(() => {
    const key = topLayer(latest.current.open);
    if (!key) return false;
    backIntent.current = true;
    latest.current.closers[key]();
    setTick((tick) => tick + 1);
    return true;
  }, []);

  const resetBackStack = useCallback(() => {
    resetIntent.current = true;
    stack.current = [];
    setTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", goBack);
    return () => subscription.remove();
  }, [goBack]);

  return { goBack, resetBackStack };
}

// What a view's header back arrow needs: the same step as hardware Back.
export type GoBackContext = { goBack: () => boolean };
