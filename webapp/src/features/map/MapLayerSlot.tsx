import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { mapTintColorForTheme } from "@shared/features/map/mapTheme";

import { useLazyComponent } from "../../lib/lazyComponent";
import { mapLayer } from "./mapChunk";
import { openingMapCamera } from "./startCameraStore";
import { waitingControls } from "./waitingMapControls";
import type { MapCtx } from "./controller/useTrustPanelsWeb";

// The map layer, drawn in the same place and colours while MapLibre loads.
export function MapLayerSlot({ ctx }: { ctx: MapCtx }) {
  const { mapRef, setSnack, t } = ctx;
  const onError = useCallback(() => setSnack(t.mapUnavailable), [setSnack, t]);
  const Layer = useLazyComponent(mapLayer, true, onError);
  const viewRef = useRef<HTMLDivElement>(null);
  // The same start camera mapHandle.ts gives every new map.
  const [waiting] = useState(() =>
    waitingControls(openingMapCamera(), () => {
      const rect = viewRef.current?.getBoundingClientRect();
      return rect && rect.width > 0 && rect.height > 0 ? [rect.width, rect.height] : null;
    }),
  );

  useLayoutEffect(() => {
    if (Layer) return;
    mapRef.current = waiting.controls;
    return () => {
      if (mapRef.current === waiting.controls) mapRef.current = null;
    };
  }, [Layer, mapRef, waiting]);

  // The layer creates its map in its own effect, which runs before this one.
  useEffect(() => {
    if (Layer) waiting.adopt(() => mapRef.current);
  }, [Layer, mapRef, waiting]);

  if (Layer) return <Layer ctx={ctx} controlsRef={mapRef} />;
  const tint = mapTintColorForTheme(ctx.themeMode, ctx.dark);
  return (
    <div className="map-layer-section">
      <div ref={viewRef} className="map-view" />
      {tint ? <div className="map-tint" style={{ background: tint }} /> : null}
    </div>
  );
}
