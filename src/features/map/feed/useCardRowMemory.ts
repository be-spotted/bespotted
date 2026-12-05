import { useCallback, useEffect, useRef, type RefObject } from "react";

import type { SpotWithMetrics } from "../../../app/types";
import { rowReturn, type MapCamera, type RowMemory } from "../navigation/phoneState";
import { mapView } from "../view/mapViewStore";
import { mapPlaceChoice } from "./mapPlaceChoice";

export type CardRowMemoryInput = {
  // Something covers the row: the list, a group, a post or a sheet.
  covered: boolean;
  // The row's feed; another feed when the row comes back puts nothing back.
  feed: string;
  spots: readonly SpotWithMetrics[];
  inView: RefObject<{ id: string | null; index: number }>;
  // Puts back the row's card (-1 when none is left) and the camera it saw.
  restore: (index: number, camera: MapCamera | null) => void;
};

// The map already stands where the row left it: jumping there again would only
// make it come to rest once more, with every name and pin measured again.
export const restsAt = (camera: MapCamera) => {
  const now = mapView.getCamera();
  return (
    !!now &&
    !mapView.isMoving() &&
    now.center[0] === camera.center[0] &&
    now.center[1] === camera.center[1] &&
    now.zoom === camera.zoom &&
    now.bearing === camera.bearing &&
    now.pitch === camera.pitch
  );
};

// webapp useFeedCardFocus with useFeedRowMemory: when something covers the
// row it remembers the map state, its card and the camera the person sees;
// coming back puts both back (phoneState rowReturn), unless another feed or a
// place picked on purpose in between wins. The app's row stays mounted under
// a cover, so this follows `covered` where the web follows the row's mount.
export function useCardRowMemory({ covered, feed, spots, inView, restore }: CardRowMemoryInput) {
  const memory = useRef<RowMemory | null>(null);
  // The map is flying to a card the row chose; its end is the camera to keep.
  const rowFlight = useRef(false);
  const wasCovered = useRef(covered);
  const latest = useRef({ feed, spots, restore });
  latest.current = { feed, spots, restore };

  useEffect(
    () =>
      mapView.subscribeRest(() => {
        const saved = memory.current;
        if (saved && !saved.camera && rowFlight.current) memory.current = { ...saved, camera: mapView.getCamera() };
        rowFlight.current = false;
      }),
    [],
  );

  useEffect(() => {
    if (wasCovered.current === covered) return;
    wasCovered.current = covered;
    const { feed: rowFeed, spots: list, restore: putBack } = latest.current;
    if (covered) {
      const { id } = inView.current;
      const spot = id ? list.find((item) => item.id === id) : undefined;
      // While the row's own flight is still landing, its end is filled in at
      // rest; another move (a group zooming in) keeps the last resting camera.
      const camera = mapView.isMoving() && rowFlight.current ? null : mapView.getCamera();
      memory.current = {
        feed: rowFeed,
        cardId: spot?.id ?? null,
        cardAt: spot ? [spot.longitude, spot.latitude] : null,
        camera,
        placeToken: mapPlaceChoice.token(),
      };
      return;
    }
    const saved = memory.current;
    memory.current = null;
    const back = saved ? rowReturn(saved, { feed: rowFeed, placeToken: mapPlaceChoice.token(), spots: list }) : null;
    if (!back) return;
    putBack(back.cardId ? list.findIndex((item) => item.id === back.cardId) : -1, back.camera);
  }, [covered, inView]);

  const noteFlight = useCallback(() => {
    rowFlight.current = true;
  }, []);
  return { noteFlight };
}
