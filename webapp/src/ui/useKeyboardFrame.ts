import { useEffect, useState, type CSSProperties } from "react";

import { keyboardFrame } from "./keyboardFrame";

// A full-screen layer with a field at its bottom: a phone browser does not
// shrink the page for the keyboard, it scrolls the page up to reach the field,
// and the layer's header leaves the screen. This puts the layer on the part of
// the screen that stays visible.
export function useKeyboardFrame(): CSSProperties | undefined {
  const [frame, setFrame] = useState<ReturnType<typeof keyboardFrame>>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () =>
      setFrame((previous) => {
        const next = keyboardFrame(window.innerHeight, viewport);
        return previous?.top === next?.top && previous?.height === next?.height ? previous : next;
      });
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  return frame ? { top: frame.top, bottom: "auto", height: frame.height } : undefined;
}
