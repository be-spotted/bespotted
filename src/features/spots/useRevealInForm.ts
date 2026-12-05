import { useRef, type RefObject } from "react";
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollView } from "react-native";

import { useMotion } from "../../ui/motion/motion";
import { revealDistance, type PanelReveal } from "./formReveal";

// webapp useRevealInScroll: a control that opens below the visible part of the
// form looks like a tap that did nothing. The form's own scroll area glides
// just far enough to show its end and the lines after it in its group, never
// so far that its start leaves the view; the sheet and the map stay still.
export function useRevealInForm(scrollRef: RefObject<ScrollView | null>) {
  const motion = useMotion();
  const scrollY = useRef(0);
  const viewHeight = useRef(0);
  return {
    onLayout: (event: LayoutChangeEvent) => {
      viewHeight.current = event.nativeEvent.layout.height;
    },
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollY.current = event.nativeEvent.contentOffset.y;
    },
    reveal: (reveal: PanelReveal) => {
      const by = revealDistance(reveal, scrollY.current, viewHeight.current);
      if (by <= 0) return;
      scrollY.current += by;
      scrollRef.current?.scrollTo({ y: scrollY.current, animated: !motion.reduced });
    },
  };
}
