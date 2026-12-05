import type { CameraRef } from "@maplibre/maplibre-react-native";
import type { RefObject } from "react";
import { Dimensions } from "react-native";

import { INITIAL_MAP_ZOOM } from "../../../lib/configConstants";
import type { MapCamera } from "../navigation/phoneState";
import { planSpotFocus, type FocusOptions } from "../spotFocusPlan";
import { mapView } from "./mapViewStore";

const NEARBY_MS = 500;

type LngLat = [number, number];
type Camera = RefObject<Pick<CameraRef, "easeTo" | "flyTo" | "jumpTo"> | null>;

export type MapCameraApi = {
  // The card in view: its pin moves into the map above the cards.
  focusSpot: (spot: { latitude: number; longitude: number }, options: FocusOptions) => void;
  // The logo, locate or a feed name: back to the person's surroundings.
  backToNearby: (position: LngLat, reducedMotion: boolean) => void;
  // The camera to put back when the map state returns (Back).
  getCamera: () => MapCamera | null;
  jumpTo: (camera: MapCamera) => void;
};

export function mapCameraApi(camera: Camera): MapCameraApi {
  return {
    focusSpot: (spot, options) => {
      const plan = planSpotFocus(mapView.getRest(), spot, options, Dimensions.get("window").width);
      if (plan.move.kind === "none") return;
      const padding = { top: options.topInset, bottom: options.bottomInset };
      const duration = plan.move.kind === "jump" ? 0 : plan.move.duration;
      const target = { center: plan.center, zoom: plan.zoom, padding, duration };
      if (plan.move.kind === "fly") camera.current?.flyTo(target);
      else camera.current?.easeTo({ ...target, easing: "ease" });
    },
    backToNearby: (position, reducedMotion) => {
      mapView.requestNearby();
      camera.current?.easeTo({
        center: position,
        zoom: INITIAL_MAP_ZOOM,
        duration: reducedMotion ? 0 : NEARBY_MS,
        easing: "ease",
      });
    },
    getCamera: mapView.getCamera,
    jumpTo: ({ center, zoom, bearing, pitch }) => camera.current?.jumpTo({ center, zoom, bearing, pitch }),
  };
}
