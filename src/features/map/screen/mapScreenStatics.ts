import AsyncStorage from "@react-native-async-storage/async-storage";

import { DEMO_STORE, INITIAL_MAP_ZOOM, SPOT_TTL_OPTIONS } from "../../../lib/config";
import { isLocalOnlySpot, normalizeSpotList } from "../../spots/storage";

// Constants and helpers the map screen's older hooks still read from the
// screen context rather than importing them. They never change, so they live
// here once instead of in the screen.
export const MAP_SCREEN_STATICS = {
  AsyncStorage,
  DEMO_STORE,
  INITIAL_MAP_ZOOM,
  SPOT_TTL_OPTIONS,
  isLocalOnlySpot,
  normalizeSpotList,
} as const;
