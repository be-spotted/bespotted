import type { Ref } from "react";

import { lazyComponent } from "../../lib/lazyComponent";
import type { MapControls } from "./MapLayerSection";
import type { MapCtx } from "./controller/useTrustPanelsWeb";

export type MapLayerProps = { ctx: MapCtx; controlsRef: Ref<MapControls> };

// MapLibre is the largest file the app has. It sits in its own chunk so the
// feed, the shell and sign-in never wait for it. The boot map starts first,
// so the layer always adopts it instead of drawing a second map.
export const mapLayer = lazyComponent<MapLayerProps>(() =>
  import("./mapBoot")
    .then(({ startBootMap }) => {
      startBootMap();
      return import("./MapLayerSection");
    })
    .then(({ MapLayerSection }) => MapLayerSection),
);
