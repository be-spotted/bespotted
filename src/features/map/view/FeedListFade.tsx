import React, { useEffect, useSyncExternalStore } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";

import { useMotion } from "../../../ui/motion/motion";
import { toastShown } from "../../../ui/overlays/toastAnchor";
import { withAlpha } from "../../../ui/theme/themeName";
import { useUiTheme } from "../../../ui/theme/UiTheme";

// webapp/src/styles/feed.css and layout.css: a fade of the sheet's colour
// under "Mapa" and "+", so they never sit on a line of text; while a toast
// shows it grows and turns solid sooner, so the toast sits on the sheet's
// colour. The grown fade is a second layer faded in, so nothing animates
// its height.
const FADE = { height: 112, solidAt: "72%" } as const;
const TOAST_FADE = { height: 184, solidAt: "24%" } as const;
const GROW_MS = 180;

const gradient = (color: string, solidAt: string) => `linear-gradient(to bottom, ${withAlpha(color, 0)}, ${color} ${solidAt})`;

export function FeedListFade({ bottomInset }: { bottomInset: number }) {
  const { colors } = useUiTheme();
  const { timing } = useMotion();
  const toast = useSyncExternalStore(toastShown.subscribe, toastShown.get);
  const grown = useSharedValue(toast ? 1 : 0);
  useEffect(() => {
    grown.value = timing(toast ? 1 : 0, GROW_MS);
  }, [grown, timing, toast]);
  const grownStyle = useAnimatedStyle(() => ({ opacity: grown.value }));

  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: TOAST_FADE.height + bottomInset }}>
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: FADE.height + bottomInset,
          experimental_backgroundImage: gradient(colors.canvas, FADE.solidAt),
        }}
      />
      <Animated.View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: gradient(colors.canvas, TOAST_FADE.solidAt) }, grownStyle]} />
    </View>
  );
}
