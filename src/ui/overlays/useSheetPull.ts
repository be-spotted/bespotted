import { useMemo, useRef } from "react";
import { Gesture } from "react-native-gesture-handler";
import { runOnJS, useSharedValue, type SharedValue } from "react-native-reanimated";

import { pullGoesBack, pullReach } from "../motion/sheetGrowMath";
import { useMotion } from "../motion/motion";
import { sheetPullMotion } from "../tokens/sheetPullMotion";
import type { SheetGrow } from "./useSheetGrow";

// Back that did not close the screen (a guard in the way) gives it back.
const LEAVE_WAIT_MS = 300;

// A finger that starts at the top of a phone screen (its scroller at 0) and
// goes down pulls the screen back into what it was opened from, as far as the
// finger is down (webapp/src/ui/sheetPull.ts). Let go far or fast enough, it
// goes back (`onBack`), else it comes back whole. Up or sideways first is the
// scroller's or the photo row's. Everything runs on the UI thread; only the
// decision to go back reaches React.
export function useSheetPull({
  grow,
  scrollTop,
  closing,
  onBack,
}: {
  grow: SheetGrow;
  scrollTop: SharedValue<number>;
  closing: boolean;
  onBack: () => void;
}) {
  const { reduced } = useMotion();
  const start = useSharedValue({ x: 0, y: 0 });
  const base = useSharedValue(0);
  const down = useSharedValue(0);
  const reach = useSharedValue(1);
  const latest = useRef({ onBack, closing, grow });
  latest.current = { onBack, closing, grow };

  return useMemo(() => {
    const goBack = () => {
      latest.current.onBack();
      setTimeout(() => {
        if (!latest.current.closing) latest.current.grow.settle();
      }, LEAVE_WAIT_MS);
    };
    const { slopPx, downRatio } = sheetPullMotion;
    return Gesture.Pan()
      .enabled(!reduced && !closing)
      .manualActivation(true)
      .onTouchesDown((event, manager) => {
        const touch = event.allTouches[0];
        if (event.numberOfTouches !== 1 || !touch || scrollTop.value > 0) {
          manager.fail();
          return;
        }
        start.value = { x: touch.absoluteX, y: touch.absoluteY };
      })
      .onTouchesMove((event, manager) => {
        const touch = event.allTouches[0];
        if (!touch) return;
        const dx = Math.abs(touch.absoluteX - start.value.x);
        const dy = touch.absoluteY - start.value.y;
        if (dy < -slopPx || (dx > slopPx && dx * downRatio > dy)) {
          manager.fail();
          return;
        }
        if (dy < slopPx) return;
        base.value = dy;
        reach.value = pullReach(grow.box.value, grow.height.value);
        manager.activate();
      })
      .onUpdate((event) => {
        down.value = Math.max(0, event.translationY - base.value);
        const pulled = Math.min(1, down.value / reach.value);
        if (grow.box.value) grow.share.value = 1 - pulled;
        else grow.drop.value = pulled * grow.height.value;
      })
      .onEnd((event, success) => {
        if (success && pullGoesBack(down.value, event.velocityY, reach.value)) runOnJS(goBack)();
        else runOnJS(grow.settle)();
      });
  }, [base, closing, down, grow, reach, reduced, scrollTop, start]);
}
