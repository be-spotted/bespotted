import { useEffect, useRef, useState } from "react";

import { SPOT_TTL_OPTIONS } from "../../lib/configConstants";
import { activeUntilProblem, endAfterStartMove, endForHours, ttlHoursUntil } from "./activeUntil";

const MINUTE_STEP = 5;

const isPreset = (hours: number) => SPOT_TTL_OPTIONS.some((option) => option.hours === hours);

export type LifetimeChoice = ReturnType<typeof useLifetimeChoice>;

// How long the post stays on the map: a preset, or a custom end counted from
// publishing (now or the planned time). It lives with the composer, so the
// custom end stays while its picker is closed.
export function useLifetimeChoice({
  draftKey,
  hours,
  publishAt,
  setHours,
}: {
  /** Changes when another post is started or edited: its lifetime starts over. */
  draftKey: string;
  hours: number;
  publishAt: string | null;
  setHours: (hours: number) => void;
}) {
  const start = publishAt ? new Date(publishAt).getTime() : Date.now();
  const [custom, setCustom] = useState(() => !isPreset(hours));
  const [end, setEnd] = useState(() => endForHours(start, hours, MINUTE_STEP));
  const lastStart = useRef(start);

  useEffect(() => {
    setCustom(!isPreset(hours));
    setEnd(endForHours(start, hours, MINUTE_STEP));
  }, [draftKey]);

  // A new publish time keeps the end while it still fits, or moves it along
  // so the post keeps its lifetime. It never stays silently out of range.
  useEffect(() => {
    const previous = lastStart.current;
    lastStart.current = start;
    if (!custom) return;
    const moved = endAfterStartMove(previous, start, end);
    setEnd(moved);
    setHours(ttlHoursUntil(start, moved));
  }, [publishAt]);

  const pickEnd = (next: number) => {
    setEnd(next);
    setHours(ttlHoursUntil(start, next));
  };

  return {
    custom,
    end,
    start,
    customEnd: custom ? end : null,
    problem: custom ? activeUntilProblem(start, end) : null,
    pickPreset: (next: number) => {
      setCustom(false);
      setHours(next);
    },
    pickCustom: () => {
      if (custom) return;
      pickEnd(endForHours(start, hours, MINUTE_STEP));
      setCustom(true);
    },
    pickEnd,
  };
}
