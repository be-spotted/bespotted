import { useEffect, useRef, type RefObject } from "react";

const DWELL_MS = 500;
const VISIBLE_RATIO = 0.5;

/**
 * Reports `[data-spot-id]` elements that stay at least half visible inside
 * `containerRef` for `DWELL_MS` while `active` is true.
 */
export function useListImpressions({
  containerRef,
  active,
  onSeen,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  active: boolean;
  onSeen: (spotId: string) => void;
}) {
  const onSeenRef = useRef(onSeen);
  onSeenRef.current = onSeen;

  useEffect(() => {
    const root = containerRef.current;
    if (!active || !root || typeof IntersectionObserver === "undefined") return;

    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const observed = new WeakSet<Element>();

    const cancel = (id: string) => {
      const timer = timers.get(id);
      if (timer === undefined) return;
      clearTimeout(timer);
      timers.delete(id);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.spotId;
          if (!id) continue;
          if (entry.isIntersecting && entry.intersectionRatio >= VISIBLE_RATIO) {
            if (timers.has(id)) continue;
            timers.set(
              id,
              setTimeout(() => {
                timers.delete(id);
                onSeenRef.current(id);
              }, DWELL_MS),
            );
          } else {
            cancel(id);
          }
        }
      },
      { root, threshold: [0, VISIBLE_RATIO] },
    );

    const observeChildren = () => {
      for (const el of root.querySelectorAll<HTMLElement>("[data-spot-id]")) {
        if (observed.has(el)) continue;
        observed.add(el);
        observer.observe(el);
      }
    };

    observeChildren();
    const mutations =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(observeChildren)
        : null;
    mutations?.observe(root, { childList: true, subtree: true });

    return () => {
      mutations?.disconnect();
      observer.disconnect();
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, [active, containerRef]);
}
