import type { Map as MaplibreMap } from "maplibre-gl";

// maplibre 6.16 starts a lone mouse-wheel zoom from a timer and fires its
// movestart without the wheel event, so a wheel just before a move makes it
// the user's too. Everything else the user does carries its event.
const WHEEL_START_MS = 400;

// Whether the user started the current move. Call it before the map's own
// movestart listeners are added, so they read this move's answer.
export function userMoves(map: MaplibreMap) {
  let wheelAt = -Infinity;
  let byUser = false;
  map.getCanvasContainer().addEventListener(
    "wheel",
    (event) => {
      wheelAt = event.timeStamp;
    },
    { passive: true },
  );
  map.on("movestart", (event) => {
    byUser = !!event.originalEvent || performance.now() - wheelAt < WHEEL_START_MS;
  });
  return { byUser: () => byUser };
}
