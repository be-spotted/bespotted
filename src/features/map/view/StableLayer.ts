import { Layer as MapLibreLayer } from "@maplibre/maplibre-react-native";
import React from "react";

import { sameSpec } from "./sameSpec";

// MapLibre's Layer turns its filter and style into native values on every
// render, whatever changed. A layer whose spec reads the same stays out of
// the render, so the map's renders cost only the layers that really change.
export const Layer = React.memo(MapLibreLayer, sameSpec);
