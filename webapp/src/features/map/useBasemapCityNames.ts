import { useEffect } from "react";
import type { FilterSpecification, Map as MaplibreMap } from "maplibre-gl";

import type { SpotCitiesPage } from "@shared/lib/api/types";

import { CITY_LABEL_FILTER, cityLabelFilter } from "@shared/features/map/quietBasemap";

// At the country level a city with posts is named by its square, so the base
// map's own name for it would show twice. Runs only when the cities or the
// level change, or a new style loads; never on a camera frame.
export function useBasemapCityNames(map: MaplibreMap | null, country: boolean, cities: SpotCitiesPage | null) {
  const names = country && cities ? cities.cities.map((city) => city.name).sort().join("\n") : "";
  useEffect(() => {
    if (!map) return;
    const hidden = names ? names.split("\n") : [];
    // isStyleLoaded() stays false while tiles load; the layers exist as soon
    // as the style is in, and style.load covers a style still on its way.
    const apply = () => {
      if (!map.style) return;
      for (const id of map.getLayersOrder()) {
        const metadata = map.getLayer(id)?.metadata as Record<string, unknown> | undefined;
        if (!metadata || !(CITY_LABEL_FILTER in metadata)) continue;
        map.setFilter(id, cityLabelFilter(metadata[CITY_LABEL_FILTER] as FilterSpecification | null, hidden));
      }
    };
    apply();
    map.on("style.load", apply);
    return () => {
      map.off("style.load", apply);
    };
  }, [map, names]);
}
