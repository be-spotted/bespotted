import { useEffect, useRef, useState, type RefObject } from "react";

// Native lazy loading starts 1250 to 2500 px ahead of the viewport, which on
// a card list means most of the page. These watch a much shorter distance.
const hasObserver = () => typeof IntersectionObserver !== "undefined";

export function useNearViewport<T extends Element>(margin = "200px"): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (near || !node) return;
    if (!hasObserver()) {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        setNear(true);
      },
      { rootMargin: margin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [margin, near]);
  return [ref, near];
}

// Calls `onNear` whenever the element is close while `active`. Turning
// `active` off and on again checks once more, so a list keeps loading while
// its end stays in view.
export function useWhenNear(ref: RefObject<Element | null>, onNear: () => void, active: boolean, margin = "400px") {
  const callback = useRef(onNear);
  callback.current = onNear;
  useEffect(() => {
    const node = ref.current;
    if (!active || !node || !hasObserver()) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) callback.current();
      },
      { rootMargin: margin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, active, margin]);
}
