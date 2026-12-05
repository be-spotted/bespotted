import { useEffect, useState } from "react";

import { isScreenUncovered, useScreenUncovered } from "../../ui/screenCover";

export type CardsEntry = "waiting" | "entering" | "done";

// The row comes back under a post, a sheet, the list or a new feed without the
// slide. It is module state, so every full page load slides in again.
let enteredThisPage = false;

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// The cards slide in from the right on the first appearance of the row in a
// page load, to show that the row moves sideways. They wait, out of sight,
// until the page is in front and nothing covers the row.
export function useCardsEntry() {
  const uncovered = useScreenUncovered();
  const [entry, setEntry] = useState<CardsEntry>(() =>
    enteredThisPage || reducedMotion() ? "done" : "waiting",
  );

  useEffect(() => {
    if (entry !== "waiting" || !uncovered) return;
    const start = () => {
      if (document.hidden || enteredThisPage || !isScreenUncovered()) return;
      enteredThisPage = true;
      setEntry("entering");
    };
    start();
    document.addEventListener("visibilitychange", start);
    return () => document.removeEventListener("visibilitychange", start);
  }, [entry, uncovered]);

  return { entry, finish: () => setEntry("done") };
}
