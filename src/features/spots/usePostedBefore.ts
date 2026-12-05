import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

import type { Spot } from "../../app/types";

const POSTED_STORE = "bespotted.composer.posted.v1";

/**
 * Whether this person has published a post: one of their own posts is on the
 * map, or this phone saw them publish before (webapp usePostedBefore keeps the
 * same flag in the browser). Unknown means no, so the place privacy line shows.
 */
export function usePostedBefore(spots: Pick<Spot, "mine">[]): boolean {
  const [stored, setStored] = useState(false);
  const ownPostLoaded = spots.some((spot) => spot.mine);
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(POSTED_STORE)
      .then((value) => active && value === "1" && setStored(true))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!ownPostLoaded || stored) return;
    setStored(true);
    void AsyncStorage.setItem(POSTED_STORE, "1").catch(() => undefined);
  }, [ownPostLoaded, stored]);
  return stored || ownPostLoaded;
}
