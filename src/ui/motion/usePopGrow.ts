import { useEffect, useState } from "react";
import { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";

import { menuMotion } from "../tokens/menuMotion";
import { useMotion } from "./motion";

// With ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS (package.json) the grow's
// transform reaches the native view only; the shadow tree, which a Pressable
// measures on press-in, takes it with the next React commit. A row measured
// at the start scale lay elsewhere than drawn, and a finger's first move
// pressed it out (adb taps have no moves). So the scale rests at 1 while
// hidden, and the settled grow is committed once more.
const AT_REST = { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] } as const;

// docs/UI_GUIDELINES.md "Motion and feedback", Menu: what the person opened
// grows out of the control that opened it, on the menu spring, fading in. It
// stays hidden until `shown`, so a view still being measured never flashes at
// a wrong place. With reduced motion it only appears. Transform and opacity
// only, on the UI thread. `pivot` is the point it grows out of, measured from
// the view's transformOrigin, for a view whose size is not known yet.
export function usePopGrow(shown: boolean, pivot?: { x: number; y: number }) {
  const { reduced } = useMotion();
  const scale = useSharedValue<number>(1);
  const opacity = useSharedValue(0);
  const [settled, setSettled] = useState(false);
  if (!shown && settled) setSettled(false);
  useEffect(() => {
    if (!shown) {
      scale.value = 1;
      opacity.value = 0;
      return;
    }
    if (reduced) {
      scale.value = 1;
      opacity.value = 1;
      return;
    }
    scale.value = menuMotion.fromScale;
    scale.value = withSpring(1, menuMotion.spring, (finished) => {
      if (finished) runOnJS(setSettled)(true);
    });
    opacity.value = withTiming(1, { duration: menuMotion.fadeMs, easing: Easing.linear });
  }, [opacity, reduced, scale, shown]);
  const pivotX = pivot?.x ?? 0;
  const pivotY = pivot?.y ?? 0;
  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: pivotX * (1 - scale.value) }, { translateY: pivotY * (1 - scale.value) }, { scale: scale.value }],
  }));
  return shown && settled ? [style, AT_REST] : style;
}
