import { useEffect, useMemo } from "react";
import { Gesture } from "react-native-gesture-handler";
import {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  Extrapolation,
} from "react-native-reanimated";

import { bsEasing } from "../motion/motion";
import { duration } from "../tokens/webTokens";
import {
  DOUBLE_TAP_ZOOM,
  clampPan,
  clampZoom,
  closesOnRelease,
  doubleTapOffset,
  dragModeFor,
  pageAfterSwipe,
  pageDrag,
  panLimit,
  zoomAround,
  type Box,
  type DragMode,
} from "./photoViewerMath";

const MODES: DragMode[] = ["none", "page", "dismiss", "zoom"];
const DRAG_START = 10;

// Swipe between the photos, pinch and double tap to zoom, drag down to close
// and a single tap to close, as the web's click on the backdrop. Only the
// photo in view zooms; turning the page resets the zoom.
export function usePhotoViewerGestures({
  box,
  count,
  index,
  reduced,
  onIndex,
  onClose,
}: {
  box: Box;
  count: number;
  index: number;
  reduced: boolean;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const page = useSharedValue(index);
  const stripX = useSharedValue(-index * box.width);
  const scale = useSharedValue(1);
  const startScale = useSharedValue(1);
  const offsetX = useSharedValue(0);
  const offsetY = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const dragY = useSharedValue(0);
  const mode = useSharedValue(0);

  // A swipe has already moved the row; the arrow buttons move it from here.
  useEffect(() => {
    scale.value = 1;
    offsetX.value = 0;
    offsetY.value = 0;
    if (page.value === index) return;
    page.value = index;
    const to = -index * box.width;
    stripX.value = reduced ? to : withTiming(to, { duration: duration.base, easing: bsEasing });
  }, [box.width, index, offsetX, offsetY, page, reduced, scale, stripX]);

  useEffect(() => {
    stripX.value = -page.value * box.width;
  }, [box.width, page, stripX]);

  const gesture = useMemo(() => {
    const settle = (to: number) => {
      "worklet";
      return reduced ? to : withTiming(to, { duration: duration.base, easing: bsEasing });
    };
    const resetZoom = () => {
      "worklet";
      scale.value = settle(1);
      offsetX.value = settle(0);
      offsetY.value = settle(0);
    };
    const keepInside = () => {
      "worklet";
      const limit = panLimit(box, scale.value);
      offsetX.value = settle(clampPan(offsetX.value, limit.x));
      offsetY.value = settle(clampPan(offsetY.value, limit.y));
    };

    const pinch = Gesture.Pinch()
      .onStart(() => {
        startScale.value = scale.value;
        startX.value = offsetX.value;
        startY.value = offsetY.value;
      })
      .onUpdate((event) => {
        const next = clampZoom(startScale.value * event.scale);
        offsetX.value = zoomAround(event.focalX - box.width / 2, startX.value, startScale.value, next);
        offsetY.value = zoomAround(event.focalY - box.height / 2, startY.value, startScale.value, next);
        scale.value = next;
      })
      .onEnd(() => {
        if (scale.value < 1.01) resetZoom();
        else keepInside();
      });

    const pan = Gesture.Pan()
      .minDistance(DRAG_START)
      .maxPointers(1)
      .onStart(() => {
        mode.value = 0;
        startX.value = offsetX.value;
        startY.value = offsetY.value;
      })
      .onUpdate((event) => {
        if (mode.value === 0) mode.value = MODES.indexOf(dragModeFor(scale.value, event.translationX, event.translationY));
        const current = MODES[mode.value];
        if (current === "zoom") {
          const limit = panLimit(box, scale.value);
          offsetX.value = clampPan(startX.value + event.translationX, limit.x);
          offsetY.value = clampPan(startY.value + event.translationY, limit.y);
        } else if (current === "page") {
          stripX.value = -page.value * box.width + pageDrag(event.translationX, page.value, count);
        } else if (current === "dismiss") {
          dragY.value = Math.max(0, event.translationY);
        }
      })
      .onEnd((event) => {
        const current = MODES[mode.value];
        if (current === "page") {
          const next = pageAfterSwipe(page.value, count, event.translationX, event.velocityX, box.width);
          stripX.value = settle(-next * box.width);
          if (next !== page.value) {
            page.value = next;
            runOnJS(onIndex)(next);
          }
        } else if (current === "dismiss") {
          if (closesOnRelease(dragY.value, event.velocityY)) runOnJS(onClose)();
          else dragY.value = settle(0);
        }
        mode.value = 0;
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd((event, success) => {
        if (!success) return;
        if (scale.value > 1.01) {
          resetZoom();
          return;
        }
        scale.value = settle(DOUBLE_TAP_ZOOM);
        offsetX.value = settle(doubleTapOffset(event.x, box.width, DOUBLE_TAP_ZOOM));
        offsetY.value = settle(doubleTapOffset(event.y, box.height, DOUBLE_TAP_ZOOM));
      });

    const singleTap = Gesture.Tap().onEnd((_event, success) => {
      if (success && scale.value <= 1.01) runOnJS(onClose)();
    });

    return Gesture.Race(Gesture.Simultaneous(pinch, pan), Gesture.Exclusive(doubleTap, singleTap));
  }, [box, count, dragY, mode, offsetX, offsetY, onClose, onIndex, page, reduced, scale, startScale, startX, startY, stripX]);

  const stripStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: stripX.value }, { translateY: dragY.value }],
  }));
  const zoomStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offsetX.value }, { translateY: offsetY.value }, { scale: scale.value }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(dragY.value, [0, box.height / 2], [1, 0.4], Extrapolation.CLAMP),
  }));

  return { gesture, stripStyle, zoomStyle, backdropStyle };
}
