import { useCallback, useRef, useState } from "react";

// Whether the profile's own name has scrolled up under the panel header, so
// the header can take the name over instead of showing it twice.
export function useNameScrolledAway() {
  const [away, setAway] = useState(false);
  const observer = useRef<IntersectionObserver | null>(null);
  const nameRef = useCallback((node: HTMLElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!node || typeof IntersectionObserver === "undefined") {
      setAway(false);
      return;
    }
    observer.current = new IntersectionObserver(
      ([entry]) => setAway(!entry.isIntersecting && entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0)),
      { root: node.closest(".sheet-scroll") },
    );
    observer.current.observe(node);
  }, []);
  return { away, nameRef };
}
