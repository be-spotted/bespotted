import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import type { MapCamera } from "../navigation/phoneState";
import { countryView } from "../countryView";
import { mapView } from "./mapViewStore";

const subscribeCountry = countryView.subscribe;
const countryShown = () => countryView.get().shown;

// A city opened from the country level keeps the country camera, so Back
// returns to the whole country (webapp useCountryCity.ts). Zoomed back out by
// hand, nothing is left to return to.
export function useCountryReturn(flyTo: (camera: MapCamera) => void) {
  const [countryReturn, setCountryReturn] = useState<MapCamera | null>(null);
  const shown = useSyncExternalStore(subscribeCountry, countryShown);
  const openCountryCity = useCallback((): void => setCountryReturn(mapView.getCamera()), []);
  const returnToCountry = useCallback(() => {
    if (countryReturn) flyTo(countryReturn);
    setCountryReturn(null);
  }, [countryReturn, flyTo]);
  useEffect(() => {
    if (shown) setCountryReturn(null);
  }, [shown]);
  return { countryReturn, openCountryCity, returnToCountry };
}
