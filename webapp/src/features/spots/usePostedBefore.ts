import { useEffect, useState } from "react";

import type { Spot } from "@shared/app/types";

const POSTED_STORE = "bespotted.composer.posted.v1";

const storedPosted = () => {
  try {
    return window.localStorage.getItem(POSTED_STORE) === "1";
  } catch {
    return false;
  }
};

/**
 * Whether this person has published a post: one of their own posts is on the
 * map, or this browser saw them publish before. Unknown means no, so the
 * place privacy line shows.
 */
export function usePostedBefore(spots: Pick<Spot, "mine">[]): boolean {
  const [stored, setStored] = useState(storedPosted);
  const ownPostLoaded = spots.some((spot) => spot.mine);
  useEffect(() => {
    if (!ownPostLoaded || stored) return;
    setStored(true);
    try {
      window.localStorage.setItem(POSTED_STORE, "1");
    } catch {}
  }, [ownPostLoaded, stored]);
  return stored || ownPostLoaded;
}
