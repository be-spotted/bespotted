import { useLayoutEffect, type RefObject } from "react";

const MARGIN = 16;

function followingLines(element: HTMLElement): number[] {
  const bottoms: number[] = [];
  for (let next = element.nextElementSibling; next; next = next.nextElementSibling) {
    if (next instanceof HTMLElement && next.offsetParent !== null && !next.classList.contains("visually-hidden")) {
      bottoms.push(next.getBoundingClientRect().bottom);
    }
  }
  return bottoms;
}

// A control that opens below the visible part of its sheet looks like a tap
// that did nothing. Once, as it opens, the sheet's own scroll area glides just
// far enough to show its end and the lines that follow it in its group (the
// end of an event, a lifetime in words), never so far that its start leaves
// the view.
// Nothing moves when it already fits, the page and the map never move, and
// with reduced motion the scroll is instant.
export function useRevealInScroll(ref: RefObject<HTMLElement | null>, active = true) {
  useLayoutEffect(() => {
    if (!active) return;
    const frame = requestAnimationFrame(() => {
      const element = ref.current;
      const scroller = element?.closest<HTMLElement>(".sheet-scroll");
      if (!element || !scroller) return;
      const box = element.getBoundingClientRect();
      const end = Math.max(box.bottom, ...followingLines(element));
      const view = scroller.getBoundingClientRect();
      const bottom = Math.min(view.bottom, window.visualViewport?.height ?? window.innerHeight);
      const by = Math.min(end + MARGIN - bottom, box.top - MARGIN - view.top);
      if (by <= 0) return;
      const instant = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      scroller.scrollBy({ top: by, behavior: instant ? "auto" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [active, ref]);
}
