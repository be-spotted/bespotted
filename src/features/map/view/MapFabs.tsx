import React, { useEffect, useRef } from "react";
import { StyleSheet, type View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaFrame } from "react-native-safe-area-context";

import type { AppLanguage } from "../../../app/types";
import { Icon } from "../../../ui/controls/Icon";
import { ScalePressable } from "../../../ui/controls/ScalePressable";
import { useMotion } from "../../../ui/motion/motion";
import { markRoundViewOrigin } from "../../../ui/motion/tapOrigin";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { elevation } from "../../../ui/tokens/webTokens";
import { locateArrow, useLocateAway } from "../location/locateArrowStore";
import { LOCATION_COPY } from "../location/locationCopy";
import { isShortScreen, MAP_FAB } from "./mapControls";
import { useLocationCentered } from "./mapViewStore";

const FAB_SHEET_GAP = MAP_FAB.sheetGap;
const LIST_CORNER_GAP = 18;
// layout.css: the locate button and the "+" over the map.
const ROUND_FAB = MAP_FAB.round;
const PRIMARY_FAB = MAP_FAB.primary;

// While locating, the crosshair pulses (webapp layout.css locate-pulse); with
// reduced motion it stays dimmed.
function useLocatePulse(locating: boolean) {
  const { reduced } = useMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(opacity);
    if (!locating) opacity.value = 1;
    else if (reduced) opacity.value = 0.6;
    else opacity.value = withRepeat(withTiming(0.35, { duration: 800, easing: Easing.bezier(0.2, 0, 0, 1) }), -1, true);
  }, [locating, opacity, reduced]);
  return useAnimatedStyle(() => ({ opacity: opacity.value }));
}

// The arrow toward the person's dot turns by a shared value the map writes on
// every frame, so it costs no render (webapp useLocateArrow.ts).
function useLocateArrowTurn() {
  const angle = useSharedValue(locateArrow.getAngle());
  useEffect(
    () =>
      locateArrow.subscribeAngle((next) => {
        angle.value = next;
      }),
    [angle],
  );
  return useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }] }));
}

type MapFabsProps = {
  // Under a cover the buttons stay mounted and only leave the layout.
  hidden: boolean;
  // In the map state, over the card row.
  aboveSheet: boolean;
  bottomUiInset: number;
  canAdd: boolean;
  feedShown: SharedValue<number>;
  language: AppLanguage;
  locate: () => void | Promise<void>;
  locating: boolean;
  peek: number;
  startPlacing: () => void;
  t: { locateOnMap: string; newSpot: string };
  userPosition: [number, number] | null;
};

// In the map state "+" and locate ride the top edge of the cards, by
// transform, so a drag moves no layout. Over the list only "+" stays, in the
// bottom right corner. They stand in their place from the first frame, as on
// the web: an entering animation would take over the transform and leave them
// on the cards, and the position belongs to this component so each mount
// starts from the sheet as it is now.
export function MapFabs({ hidden, aboveSheet, bottomUiInset, canAdd, feedShown, language, locate, locating, peek, startPlacing, t, userPosition }: MapFabsProps) {
  const { colors } = useUiTheme();
  const centered = useLocationCentered(userPosition);
  // While locating the crosshair keeps its pulse.
  const away = useLocateAway() && !locating;
  const arrowTurn = useLocateArrowTurn();
  // On its side the phone has no room for a column over the cards.
  const row = isShortScreen(useSafeAreaFrame().height);
  const plus = useRef<View>(null);
  const pulse = useLocatePulse(locating);
  const listLift = bottomUiInset + LIST_CORNER_GAP;
  const position = useAnimatedStyle(() => ({
    transform: [{ translateY: aboveSheet ? -(Math.min(feedShown.value, peek) + FAB_SHEET_GAP) : -listLift }],
  }));
  return (
    <Animated.View pointerEvents="box-none" style={[styles.stack, row && styles.row, hidden && styles.hidden, position]}>
      {aboveSheet && (
        <ScalePressable
          accessibilityRole="button"
          accessibilityLabel={locating ? LOCATION_COPY[language].locatingOnMap : t.locateOnMap}
          accessibilityState={{ busy: locating, selected: centered }}
          onPress={() => void locate()}
          style={[styles.round, { backgroundColor: colors.canvas, borderColor: colors.border }]}
        >
          <Animated.View style={pulse}>
            {away ? (
              <Animated.View style={arrowTurn}>
                <Icon name="navigation" size={26} color={colors.accent} />
              </Animated.View>
            ) : (
              <Icon name={centered ? "crosshairs-gps" : "crosshairs"} size={26} color={centered ? colors.accent : colors.textSecondary} />
            )}
          </Animated.View>
        </ScalePressable>
      )}
      {canAdd && (
        <ScalePressable
          accessibilityRole="button"
          ref={plus}
          accessibilityLabel={t.newSpot}
          onPress={() => {
            markRoundViewOrigin(plus);
            startPlacing();
          }}
          style={[styles.primary, { backgroundColor: colors.actionPrimary }]}
        >
          <Icon name="plus" size={30} color={colors.onActionPrimary} />
        </ScalePressable>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hidden: { display: "none" },
  stack: { position: "absolute", right: MAP_FAB.right, bottom: 0, alignItems: "center", gap: MAP_FAB.gap },
  row: { flexDirection: "row" },
  round: {
    width: ROUND_FAB,
    height: ROUND_FAB,
    borderRadius: ROUND_FAB / 2,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  primary: {
    width: PRIMARY_FAB,
    height: PRIMARY_FAB,
    borderRadius: PRIMARY_FAB / 2,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: elevation.primaryFab,
  },
});
