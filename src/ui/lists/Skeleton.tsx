import React, { createContext, useContext, useEffect, useState } from "react";
import { View, type DimensionValue } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { bsEasing, useMotion } from "../motion/motion";
import { useUiTheme } from "../theme/UiTheme";
import { duration, radius, space } from "../tokens/webTokens";

// webapp/src/ui/RowSkeleton.tsx and PostSkeleton.tsx: placeholders in the
// shape of the rows that replace them, all pulsing together (1.4s, to 45%),
// still with reduced motion.
const PULSE_MS = 1400;
const PULSE_LOW = 0.45;
// A load that answers fast never shows its skeleton: the list waits unseen,
// then fades in. Without the wait a quick answer flashes it for a few frames.
const APPEAR_DELAY_MS = 250;
const LINE_HEIGHT = 12;
const BUBBLE_PADDING_Y = 10;

const PulseContext = createContext<SharedValue<number> | null>(null);

function usePulse() {
  const motion = useMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (motion.reduced) {
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(withTiming(PULSE_LOW, { duration: PULSE_MS, easing: bsEasing }), -1, true);
    return () => cancelAnimation(pulse);
  }, [motion.reduced, pulse]);
  return pulse;
}

type BlockShape = { width: DimensionValue; height: number; round?: boolean };

function PulsingBlock({ width, height, round = false, pulse }: BlockShape & { pulse: SharedValue<number> }) {
  const { colors } = useUiTheme();
  const style = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: round ? height / 2 : radius.sm,
          backgroundColor: colors.surfaceRaised,
        },
        style,
      ]}
    />
  );
}

function StandaloneBlock(props: BlockShape) {
  const pulse = usePulse();
  return <PulsingBlock {...props} pulse={pulse} />;
}

// Inside a skeleton list every block shares the list's one pulse.
export function SkeletonBlock(props: BlockShape) {
  const shared = useContext(PulseContext);
  return shared ? <PulsingBlock {...props} pulse={shared} /> : <StandaloneBlock {...props} />;
}

export type RowSkeletonShape = "row" | "reply" | "bubble";

// `late`: the rows are only made once the wait is over, for a skeleton with
// nothing under it that a quick load would build for nothing.
function SkeletonList({ label, late = false, children }: React.PropsWithChildren<{ label: string; late?: boolean }>) {
  const pulse = usePulse();
  const motion = useMotion();
  const appear = useSharedValue(0);
  const [due, setDue] = useState(!late);
  useEffect(() => {
    if (due) return;
    const timer = setTimeout(() => setDue(true), APPEAR_DELAY_MS);
    return () => clearTimeout(timer);
  }, [due]);
  useEffect(() => {
    if (!due) return;
    // Reduced motion drops the fade, not the wait: by default it would skip both.
    appear.value = withDelay(
      late ? 0 : APPEAR_DELAY_MS,
      withTiming(1, { duration: motion.reduced ? 0 : duration.base, easing: Easing.in(Easing.ease) }),
      ReduceMotion.Never,
    );
    return () => cancelAnimation(appear);
  }, [appear, due, late, motion.reduced]);
  const style = useAnimatedStyle(() => ({ opacity: appear.value }));
  return (
    <PulseContext.Provider value={pulse}>
      <Animated.View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={style}>
        {due ? children : null}
      </Animated.View>
    </PulseContext.Provider>
  );
}

function SkeletonLines({ widths }: { widths: DimensionValue[] }) {
  return (
    <View style={{ flex: 1, minWidth: 0, gap: space[2], paddingTop: space[1] }}>
      {widths.map((width, index) => (
        <SkeletonBlock key={index} width={width} height={LINE_HEIGHT} />
      ))}
    </View>
  );
}

export function RowSkeleton({ label, shape, rows = 4, late }: { label: string; shape: RowSkeletonShape; rows?: number; late?: boolean }) {
  const { colors } = useUiTheme();
  const bubbled = shape !== "row";
  return (
    <SkeletonList label={label} late={late}>
      {Array.from({ length: rows }, (_, index) => (
        <View
          key={index}
          style={{
            flexDirection: "row",
            justifyContent: shape === "bubble" && index % 2 ? "flex-end" : "flex-start",
            gap: space[3],
            paddingVertical: space[3],
            paddingHorizontal: space[4],
            borderBottomWidth: shape === "row" ? 1 : 0,
            borderBottomColor: colors.border,
          }}
        >
          {shape === "bubble" ? null : <SkeletonBlock width={shape === "reply" ? 28 : 40} height={shape === "reply" ? 28 : 40} round />}
          <View
            style={
              bubbled
                ? {
                    flexBasis: shape === "reply" ? "60%" : "55%",
                    paddingVertical: shape === "reply" ? space[2] : BUBBLE_PADDING_Y,
                    paddingHorizontal: space[3],
                    borderRadius: radius.lg,
                    backgroundColor: colors.surfaceHover,
                  }
                : { flex: 1 }
            }
          >
            <SkeletonLines widths={["36%", "70%"]} />
          </View>
        </View>
      ))}
    </SkeletonList>
  );
}

export function PostSkeleton({ label, rows = 5 }: { label: string; rows?: number }) {
  const { colors } = useUiTheme();
  return (
    <SkeletonList label={label}>
      {Array.from({ length: rows }, (_, index) => (
        <View
          key={index}
          style={{
            flexDirection: "row",
            gap: space[3],
            paddingVertical: space[3],
            paddingHorizontal: space[4],
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
          }}
        >
          <SkeletonBlock width={40} height={40} round />
          <SkeletonLines widths={["44%", "92%", "62%"]} />
        </View>
      ))}
    </SkeletonList>
  );
}
