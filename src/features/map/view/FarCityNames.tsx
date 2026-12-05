import type { Map as MapView } from "@maplibre/maplibre-react-native";
import { Layer } from "./StableLayer";
import type { FilterSpecification, SymbolLayerSpecification } from "@maplibre/maplibre-gl-style-spec";
import React, { useMemo } from "react";

import type { CountryCities } from "../countryLayout";
import { cityLabelFilter, farCityLayers } from "../quietBasemap";

type FarCityNamesProps = {
  // The cities with a square, which names them; null away from the country level.
  cities: CountryCities | null;
  baseStyle: NonNullable<React.ComponentProps<typeof MapView>["mapStyle"]>;
};

// The base map's large city names as faint background text at the country
// level, without the cities a square already names (webapp
// useBasemapCityNames.ts). Own layers, because a base layer's filter cannot
// change under a live map; they come and go only with the style.
export const FarCityNames = React.memo(function FarCityNames({ baseStyle, cities }: FarCityNamesProps) {
  const layers = useMemo(() => (typeof baseStyle === "string" ? [] : farCityLayers(baseStyle)), [baseStyle]);
  const hidden = useMemo(() => (cities ? cities.cities.map((city) => city.name).sort() : []), [cities]);
  return (
    <>
      {layers.map((layer) => {
        const filter = cityLabelFilter(layer.filter as FilterSpecification | null, hidden);
        return (
          <Layer
            key={layer.id}
            id={layer.id}
            type="symbol"
            source={layer.source}
            source-layer={layer.sourceLayer}
            afterId={layer.base}
            maxzoom={layer.maxzoom}
            {...(filter ? { filter } : {})}
            layout={layer.layout as SymbolLayerSpecification["layout"]}
            paint={layer.paint as SymbolLayerSpecification["paint"]}
          />
        );
      })}
    </>
  );
});
