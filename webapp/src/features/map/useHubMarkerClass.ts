import { useEffect } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

const mark = (map: MaplibreMap, hubIds: ReadonlySet<string>, className: string) => {
  for (const element of map.getCanvasContainer().querySelectorAll<HTMLElement>(".place-hub")) {
    element.classList.toggle(className, hubIds.has(element.dataset.hubId ?? ""));
  }
};

const NONE: ReadonlySet<string> = new Set();
// Tile place ids hold "|", so the ids are joined with a character no id has.
const SEPARATOR = "\u0000";

// Puts a class on hub markers, by hub id, while any are given.
export function useHubMarkerClass(
  map: MaplibreMap | null,
  hubIds: string | readonly string[] | null,
  className: string,
) {
  const key = typeof hubIds === "string" ? hubIds : (hubIds ?? []).join(SEPARATOR);
  useEffect(() => {
    const ids: ReadonlySet<string> = new Set(key ? key.split(SEPARATOR) : []);
    if (!map || !ids.size) return;
    mark(map, ids, className);
    // Hub markers come and go as the map moves, so mark new ones too.
    const observer = new MutationObserver(() => mark(map, ids, className));
    observer.observe(map.getCanvasContainer(), { childList: true });
    return () => {
      observer.disconnect();
      mark(map, NONE, className);
    };
  }, [className, key, map]);
}
