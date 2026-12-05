import React, { useLayoutEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming } from "react-native-reanimated";

import { settleSheetLevel } from "../feed/sheetStops";
import { COMPOSER_LEVELS, type ComposerLevel } from "../../spots/composerSheetStops";
import { ComposerFooterShift } from "../../spots/composerFooterShift";
import { ImeKeyboardAvoidingView } from "../../../ui/ImeKeyboardAvoidingView";
import { bsEasing, useMotion } from "../../../ui/motion/motion";
import { SheetWindow, type GrowLook } from "../../../ui/overlays/SheetWindow";
import { useSheetGrow } from "../../../ui/overlays/useSheetGrow";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { elevation, radius } from "../../../ui/tokens/webTokens";

// webapp composer.css .composer-sheet.docked and feed.css .feed-puller: a
// bottom sheet with a 20 corner, a 12 top padding and a 38 by 4 handle in a
// 28 tall strip. The sheet settles in 210ms.
const PULLER = { height: 28, paddingTop: 10, handleWidth: 38, handleHeight: 4 } as const;
const SETTLE_MS = 210;
// Room under the sheet while it is dragged up, so no map shows below it.
const SKIRT = 2000;
// The window it grows through reaches this far over the sheet, so its shadow
// on the map is not cut.
const SHADOW_ROOM = 16;

export type ComposerFrameProps = {
  children: ReactNode;
  closing: boolean;
  onClosed: () => void;
  docked: boolean;
  label: string;
  level: ComposerLevel;
  stops: { peek: number; expanded: number; full: number };
  topInset: number;
  onLevel: (level: ComposerLevel) => void;
};

// The composer's frame. Docked (a new post on a phone) it is a bottom sheet
// over the map with three stops that depend on the screen only: the place row
// while the pin moves, 60%, and full while typing. The keyboard lifts it and
// the full stop ends at the keyboard, so the field and the button stay in
// view. A drag moves the sheet as one piece (transform only) and settles on a
// stop. Docked it grows out of "+" and shrinks back into it, as every phone
// screen does (useSheetGrow), through a window the size of the sheet. Not
// docked (the post editor) it covers the screen.
export function ComposerSheetFrame({ children, closing, onClosed, docked, label, level, stops, topInset, onLevel }: ComposerFrameProps) {
  const { colors } = useUiTheme();
  const motion = useMotion();
  // The room above the keyboard, measured; the window until the first layout.
  const [room, setRoom] = useState(stops.full - topInset);
  const offset = useSharedValue(0);
  const dragStart = useSharedValue(0);
  const full = Math.max(room, stops.peek);
  const points = { peek: Math.min(stops.peek, full), expanded: Math.min(stops.expanded, full), full };
  const height = points[level];

  // A new stop is laid out at once; the offset that animated the sheet to it
  // goes back to zero in the same pass. The height is set with it, from the
  // same shared-value write as the offset, so the UI thread takes both in one
  // frame: with the height in a React commit instead, the new height could
  // land a frame before the offset reset, and a sheet lowered to its peek sat
  // off screen for that frame (it vanished, then came back).
  const sheetHeight = useSharedValue(height);
  useLayoutEffect(() => {
    sheetHeight.value = height;
    offset.value = 0;
  }, [height]);

  const settle = (target: ComposerLevel) => onLevel(target);
  const drag = Gesture.Pan()
    .onStart(() => {
      dragStart.value = offset.value;
    })
    .onUpdate((event) => {
      const next = dragStart.value + event.translationY;
      offset.value = Math.min(height - points.peek, Math.max(height - points.full, next));
    })
    .onEnd((event, success) => {
      // A drag the system took away (a back swipe, a second finger) is not a throw: the sheet goes back where it was.
      const target = settleSheetLevel(height - (success ? offset.value : dragStart.value), success ? event.velocityY : 0, points, COMPOSER_LEVELS);
      const to = height - points[target];
      if (motion.reduced || to === offset.value) {
        runOnJS(settle)(target);
        return;
      }
      offset.value = withTiming(to, { duration: SETTLE_MS, easing: bsEasing }, (done) => {
        if (done) runOnJS(settle)(target);
      });
    });
  // The sheet reaches this far under the screen, so Publish can stay on the
  // bottom edge while a drag lifts the sheet.
  const extra = points.full - points.peek;
  // From the middle and the full stop Publish stays put until the sheet goes
  // under the middle one; it moves with the sheet below that.
  const lowest = level === "full" ? height - points.expanded : 0;
  const footerShift = useDerivedValue(() => Math.min(extra, -Math.min(offset.value, lowest)), [extra, lowest]);
  const moved = useAnimatedStyle(() => ({ height: sheetHeight.value + SHADOW_ROOM + extra, transform: [{ translateY: offset.value }] }), [extra]);
  const grow = useSheetGrow({ closing, onClosed });
  // The layer's top in the window: the sheet sits on the bottom of the room.
  const layerTop = topInset + room - height - SHADOW_ROOM;
  const look: GrowLook = {
    ...grow,
    box: useDerivedValue(() => {
      const box = grow.box.value;
      return box && { ...box, top: box.top - layerTop, bottom: box.bottom - layerTop };
    }, [layerTop]),
    height: useDerivedValue(() => height + SHADOW_ROOM + extra, [height, extra]),
  };

  if (!docked) {
    return (
      <View
        accessibilityLabel={label}
        accessibilityViewIsModal
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.canvas, paddingTop: topInset }]}
      >
        <ImeKeyboardAvoidingView behavior="height" style={{ flex: 1 }}>
          {children}
        </ImeKeyboardAvoidingView>
      </View>
    );
  }

  const atFull = level === "full";
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { paddingTop: topInset }]}>
      <ImeKeyboardAvoidingView behavior="height" pointerEvents="box-none" style={{ flex: 1 }}>
        <View pointerEvents="box-none" style={{ flex: 1, justifyContent: "flex-end" }} onLayout={(event) => setRoom(event.nativeEvent.layout.height)}>
          <Animated.View
            accessibilityLabel={label}
            importantForAccessibility={closing ? "no-hide-descendants" : "auto"}
            pointerEvents={closing ? "none" : "box-none"}
            style={[{ marginBottom: -extra }, moved]}
          >
            <View
              pointerEvents="none"
              style={{ position: "absolute", left: 0, right: 0, top: "100%", height: SKIRT, backgroundColor: colors.canvas }}
            />
            <SheetWindow grow={look} background="transparent" passThrough>
              <View
                style={{
                  position: "absolute",
                  top: SHADOW_ROOM,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  paddingTop: 12,
                  paddingBottom: extra,
                  backgroundColor: colors.canvas,
                  borderTopLeftRadius: atFull ? 0 : radius.sheet,
                  borderTopRightRadius: atFull ? 0 : radius.sheet,
                  boxShadow: elevation.bottomSheet,
                }}
              >
                <GestureDetector gesture={drag}>
                  <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: PULLER.height, paddingTop: PULLER.paddingTop, alignItems: "center", zIndex: 1 }}>
                    <View style={{ width: PULLER.handleWidth, height: PULLER.handleHeight, borderRadius: radius.pill, backgroundColor: colors.borderStrong }} />
                  </View>
                </GestureDetector>
                <ComposerFooterShift.Provider value={footerShift}>{children}</ComposerFooterShift.Provider>
              </View>
            </SheetWindow>
          </Animated.View>
        </View>
      </ImeKeyboardAvoidingView>
    </View>
  );
}
