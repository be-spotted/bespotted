import { useEffect, useState } from "react";

const FIRST_BATCH = 6;
const PAST_KEPT = 3;

// How many of a long list to mount: first the ones in view (from the start,
// or around the one the list comes back to), the rest two frames later, after
// the first ones have painted. The later ones are off screen (to the right of
// the cards, below the rows), so nothing appears or moves, and opening the
// list or the cards no longer waits for 80 posts at once.
export function useStagedCount(items: readonly { id: string }[], keepId: string | null) {
  const [count, setCount] = useState(() => {
    const kept = keepId ? items.findIndex((item) => item.id === keepId) : -1;
    return Math.max(FIRST_BATCH, kept + PAST_KEPT + 1);
  });
  const total = items.length;
  useEffect(() => {
    if (count >= total) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setCount(total));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [count, total]);
  return Math.min(count, total);
}
