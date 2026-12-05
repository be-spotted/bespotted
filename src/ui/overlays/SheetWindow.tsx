import React from "react";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import { windowAt, windowShifts } from "../motion/sheetGrowMath";
import type { OriginBox } from "../motion/tapOrigin";

type Read<T> = { readonly value: T };
// What the window is drawn from (useSheetGrow's values, or a layer's own).
export type GrowLook = {
  box: Read<OriginBox | null>;
  share: Read<number>;
  drop: Read<number>;
  alpha: Read<number>;
  width: Read<number>;
  height: Read<number>;
};

type Corner = "topLeft" | "topRight" | "bottomLeft" | "bottomRight";

const RADIUS: Record<Corner, "borderTopLeftRadius" | "borderTopRightRadius" | "borderBottomLeftRadius" | "borderBottomRightRadius"> = {
  topLeft: "borderTopLeftRadius",
  topRight: "borderTopRightRadius",
  bottomLeft: "borderBottomLeftRadius",
  bottomRight: "borderBottomRightRadius",
};

function useCornerStyle(grow: GrowLook, corner: Corner) {
  return useAnimatedStyle(() => {
    const box = grow.box.value;
    if (!box) {
      return corner === "topLeft"
        ? { opacity: grow.alpha.value, transform: [{ translateX: 0 }, { translateY: grow.drop.value }], [RADIUS[corner]]: 0 }
        : { transform: [{ translateX: 0 }, { translateY: 0 }], [RADIUS[corner]]: 0 };
    }
    const win = windowAt(box, grow.width.value, grow.height.value, grow.share.value);
    const shift = windowShifts(win, grow.width.value, grow.height.value)[corner];
    const moved = { transform: [{ translateX: shift.x }, { translateY: shift.y }], [RADIUS[corner]]: win.r };
    return corner === "topLeft" ? { ...moved, opacity: grow.alpha.value } : moved;
  });
}

// The screen as the window it grows through (sheetGrowMath.ts windowShifts).
// At rest every view is the screen, unmoved and square: nothing is drawn
// for it and it makes no layer.
// `passThrough`: touches on the window's own views go on to what is under it.
export function SheetWindow({
  grow,
  background,
  passThrough = false,
  children,
}: React.PropsWithChildren<{ grow: GrowLook; background: string; passThrough?: boolean }>) {
  const topLeft = useCornerStyle(grow, "topLeft");
  const topRight = useCornerStyle(grow, "topRight");
  const bottomLeft = useCornerStyle(grow, "bottomLeft");
  const bottomRight = useCornerStyle(grow, "bottomRight");
  const content = useAnimatedStyle(() => {
    const box = grow.box.value;
    if (!box) return { transform: [{ translateX: 0 }, { translateY: 0 }] };
    const shift = windowShifts(windowAt(box, grow.width.value, grow.height.value, grow.share.value), grow.width.value, grow.height.value).content;
    return { transform: [{ translateX: shift.x }, { translateY: shift.y }] };
  });
  const events = passThrough ? "box-none" : "auto";
  return (
    <Animated.View pointerEvents={events} style={[styles.clip, topLeft]}>
      <Animated.View pointerEvents={events} style={[styles.clip, topRight]}>
        <Animated.View pointerEvents={events} style={[styles.clip, bottomLeft]}>
          <Animated.View pointerEvents={events} style={[styles.clip, bottomRight]}>
            <Animated.View pointerEvents={events} style={[StyleSheet.absoluteFill, { backgroundColor: background }, content]}>
              {children}
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ clip: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, overflow: "hidden" } });
