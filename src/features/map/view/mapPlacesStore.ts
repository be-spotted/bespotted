import { useStoreValue, valueStore } from "../../../lib/valueStore";
import type { LoadedPlaces } from "../useDraftHubPlace";

// The base map's meeting places around the view, for the composer's place row
// (useDraftHubName), outside React state so the map screen does not render
// again when the map reads new places.
export const mapPlaces = valueStore<LoadedPlaces>({ places: [], area: null });
export const useLoadedMapPlaces = () => useStoreValue(mapPlaces);
