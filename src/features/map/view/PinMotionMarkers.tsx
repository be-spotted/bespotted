import { Marker } from "@maplibre/maplibre-react-native";
import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import { SPOT_PIN } from "../spotPin";
import { SPOT_PIN_SCALE } from "../spotPinFeatures";
import { BreathRing, BREATH_ROOM } from "./BreathRing";
import type { LevelSpread } from "./levelFeatures";
import { PinOutMarker } from "./PinOutMarker";
import type { PinsGoingOut } from "./usePinsGoingOut";

const NO_OFFSET: readonly [number, number] = [0, 0];

type PinMotionMarkersProps = {
  language: AppLanguage;
  // The lone pins of the level shown, their fan-out and the ones drawn as
  // their letter (pinDepth.ts).
  pins: ReadonlySet<string>;
  spread: LevelSpread | undefined;
  letters: readonly string[];
  // Pins the map does not show where they stand: the open pin (drawn by its
  // own source) and the copies of a level switch.
  away: ReadonlySet<string>;
  pinOpacity: number;
  goingOut: PinsGoingOut;
  // Running meetups with a pin of their own (pinBreathPins.ts).
  breathing: readonly SpotWithMetrics[];
  breath: SharedValue<number>;
};

// Views over the map's own pins for the motions its layers cannot play: a pin
// going out at its post's end and the breath of a running meetup. Each one is
// a native marker the map moves itself; what moves in it runs on the UI
// thread.
export const PinMotionMarkers = React.memo(function PinMotionMarkers({ away, breath, breathing, goingOut, language, letters, pinOpacity, pins, spread }: PinMotionMarkersProps) {
  const { outgoing, onGone, onShown } = goingOut;
  const copies = outgoing.filter(({ spot }) => pins.has(spot.id) && !away.has(spot.id));
  // An ended post with no pin of its own here, and not the open pin, has
  // nothing to play: it goes at once.
  useEffect(() => {
    for (const { spot } of outgoing) if (!pins.has(spot.id) && !away.has(spot.id)) onGone(spot.id);
  }, [away, onGone, outgoing, pins]);
  // The point is the pin's tip; the ring sits on its disk.
  const tipToDisk = SPOT_PIN.MIDDLE * SPOT_PIN_SCALE;
  return (
    <>
      {copies.map(({ spot }) => (
        <PinOutMarker
          key={spot.id}
          spot={spot}
          language={language}
          offset={spread?.get(spot.id) ?? NO_OFFSET}
          opacity={pinOpacity}
          letter={letters.includes(spot.id)}
          onShown={onShown}
          onGone={onGone}
        />
      ))}
      {breathing
        .filter((spot) => !away.has(spot.id) && !goingOut.isGoingOut(spot.id))
        .map((spot) => {
          const [x, y] = spread?.get(spot.id) ?? NO_OFFSET;
          return (
            <Marker
              key={spot.id}
              id={`pin-breath-${spot.id}`}
              lngLat={[spot.longitude, spot.latitude]}
              anchor="center"
              offset={[x, y - tipToDisk]}
              pointerEvents="none"
            >
              <View collapsable={false} style={styles.breath}>
                <BreathRing breath={breath} />
              </View>
            </Marker>
          );
        })}
    </>
  );
});

const styles = StyleSheet.create({
  breath: { width: BREATH_ROOM, height: BREATH_ROOM, alignItems: "center", justifyContent: "center" },
});
