import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AnimationEvent, CSSProperties } from "react";

import type { PanelWidth } from "./usePanelWidth";

// The keyframes on .app-column in panel.css.
const PANEL_ANIMATION = "panel-slide-panel";
// Ends the slide when the browser never reports the animation end.
const FALLBACK_MS = 1000;

type Slide = { from: number; to: number };

export type PanelSlide = {
  sliding: boolean;
  style: CSSProperties;
  toggle: () => void;
  onAnimationEnd: (event: AnimationEvent<HTMLElement>) => void;
};

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Animates the panel toggle with transforms only. For the length of the slide
// the panel keeps its wider layout and the map its larger size, so the page
// lays out once and the map resizes once, and the compositor moves the rest.
export function usePanelSlide(panel: PanelWidth, enabled: boolean, resizeMap: () => void): PanelSlide {
  const [slide, setSlide] = useState<Slide | null>(null);
  // A drag, a window resize or a hidden panel during the slide ends it.
  const current = slide && enabled && slide.to === panel.width ? slide : null;
  const sliding = !!current;
  const wide = current ? Math.max(current.from, current.to) : panel.width;
  const narrow = current ? Math.min(current.from, current.to) : panel.width;

  useEffect(() => {
    if (!slide) return;
    if (!current) {
      setSlide(null);
      return;
    }
    const timer = window.setTimeout(() => setSlide(null), FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [slide, current]);

  // maplibre follows its container up to 50ms late. The slide swaps the map
  // size and the transform that hides the swap in one frame.
  const last = useRef({ sliding, narrow });
  useLayoutEffect(() => {
    const previous = last.current;
    last.current = { sliding, narrow };
    if (previous.sliding !== sliding && previous.narrow !== narrow) resizeMap();
  });

  const toggle = () => {
    if (current) return;
    const to = panel.toggleWidth;
    if (enabled && to !== panel.width && !reducedMotion()) setSlide({ from: panel.width, to });
    panel.toggle();
  };

  const onAnimationEnd = useCallback((event: AnimationEvent<HTMLElement>) => {
    if (event.target === event.currentTarget && event.animationName === PANEL_ANIMATION) setSlide(null);
  }, []);

  // The panel edge, measured from where it sits at the narrow width.
  const span = wide - narrow;
  const expanding = !!current && current.to > current.from;
  const style = {
    "--shell-panel": `${wide}px`,
    ...(current
      ? {
          "--shell-map-panel": `${narrow}px`,
          "--panel-slide-span": `${span}px`,
          "--panel-slide-from": `${expanding ? 0 : -span}px`,
          "--panel-slide-to": `${expanding ? -span : 0}px`,
        }
      : null),
  } as CSSProperties;

  return { sliding, style, toggle, onAnimationEnd };
}
