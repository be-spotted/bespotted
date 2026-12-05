import { useEffect, useState, type RefObject } from "react";
import { Dimensions, Keyboard, type View } from "react-native";

import { sameBox, type Box } from "./menuPosition";

// Frames the anchor has to stay put, with the keyboard down, before a
// following menu stops measuring it.
const SETTLED_FRAMES = 20;

// Where the menu's button is in the window. With `follow` it is measured
// again every frame until it has settled, and again when the keyboard or the
// window changes: a composer chip's menu opens as the phone keyboard goes down
// and the sheet settles under it, as webapp/src/ui/Menu.tsx `follow` does.
export function useAnchorBox(anchor: RefObject<View | null>, follow: boolean): Box | null {
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    let alive = true;
    let frame: number | null = null;
    let still = 0;
    let last: Box | null = null;
    const measure = () =>
      anchor.current?.measureInWindow((x, y, width, height) => {
        if (!alive) return;
        const next = { x, y, width, height };
        still = sameBox(last, next) ? still + 1 : 0;
        last = next;
        setBox((previous) => (sameBox(previous, next) ? previous : next));
      });
    measure();
    if (!follow) {
      return () => {
        alive = false;
      };
    }
    const track = () => {
      measure();
      frame = still < SETTLED_FRAMES || Keyboard.isVisible() ? requestAnimationFrame(track) : null;
    };
    const wake = () => {
      still = 0;
      if (frame === null) frame = requestAnimationFrame(track);
    };
    frame = requestAnimationFrame(track);
    const subscriptions = [
      Keyboard.addListener("keyboardDidHide", wake),
      Keyboard.addListener("keyboardDidShow", wake),
      Dimensions.addEventListener("change", wake),
    ];
    return () => {
      alive = false;
      if (frame !== null) cancelAnimationFrame(frame);
      for (const subscription of subscriptions) subscription.remove();
    };
  }, [anchor, follow]);
  return box;
}
