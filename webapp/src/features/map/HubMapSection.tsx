import type { Map as MaplibreMap } from "maplibre-gl";

import type { MapCtx } from "./controller/useTrustPanelsWeb";
import { useDraftHubRange } from "./useDraftHubRange";
import { usePlacingCircles } from "./usePlacingCircles";

// Circles of places on the map while a post is placed: the reach it lands in
// and the places around it.
export function HubMapSection({ ctx, map }: { ctx: MapCtx; map: MaplibreMap | null }) {
  const colorKey = `${ctx.themeMode}|${ctx.dark}`;
  useDraftHubRange(map, ctx.placing ? ctx.draftHubPlace : null, colorKey);
  usePlacingCircles(
    map,
    ctx.placing
      ? { coordinate: ctx.draftCoordinate, overrides: ctx.placeHubOverrides, target: ctx.draftHubPlace, colorKey }
      : null,
  );
  return null;
}
