import type { Map as MaplibreMap } from "maplibre-gl";

import { SPOT_SOURCE_ID } from "./mapLayers";

// The real marker a copy stands in for: a feature of the spots source, or a
// place hub's DOM marker.
export type HideTarget = { featureId: number } | { hubId: string };

const HUB_STYLE_ID = "map-transition-hubs";

// Hides the real markers while their copies move: features through the
// `moving` feature state, drawn in the map's next frame, and hubs through one
// style rule per hub, so a hub marker made later (new data swaps them late) is
// hidden as well. A hub's square hides at once; its name fades back after.
export function createHiddenMarkers(map: MaplibreMap) {
  const style = document.createElement("style");
  style.id = HUB_STYLE_ID;
  document.head.appendChild(style);
  let features = new Set<number>();
  let rules = "";

  return {
    features: (targets: HideTarget[]) => {
      const wanted = new Set<number>();
      for (const target of targets) if ("featureId" in target) wanted.add(target.featureId);
      if (map.getSource(SPOT_SOURCE_ID)) {
        for (const id of features) if (!wanted.has(id)) map.setFeatureState({ source: SPOT_SOURCE_ID, id }, { moving: false });
        for (const id of wanted) if (!features.has(id)) map.setFeatureState({ source: SPOT_SOURCE_ID, id }, { moving: true });
      }
      features = wanted;
    },
    hubs: (targets: HideTarget[]) => {
      const ids = new Set<string>();
      for (const target of targets) if ("hubId" in target) ids.add(target.hubId);
      const selector = [...ids].map((id) => `.place-hub[data-hub-id="${CSS.escape(id)}"]`).join(",");
      const next = selector
        ? `${selector}{pointer-events:none}` +
          `:is(${selector}) .place-hub-square{visibility:hidden}` +
          `:is(${selector}) .place-hub-note,:is(${selector}) .spot-note-tail{opacity:0}`
        : "";
      if (next === rules) return;
      rules = next;
      style.textContent = next;
    },
    remove: () => style.remove(),
  };
}
