import type { SpotWithMetrics } from "../../app/types";
import { layoutCoLocatedSpots } from "./spotLocationLayout";
import { SPOT_PIN_SCALE } from "./spotPinFeatures";

// Pins at the same place fan out around it, as in the app. The app lays them
// out in screen pixels at its own pin scale; here they grow with the pin.
export type PinSpread = Map<string, [number, number]>;

export const pinSpreadOf = (spots: SpotWithMetrics[]): PinSpread =>
  new Map(
    layoutCoLocatedSpots(spots).map(({ offset: [x, y], spot }) => [
      spot.id,
      [x / SPOT_PIN_SCALE, y / SPOT_PIN_SCALE],
    ]),
  );

export const pinShift = (spread: PinSpread, spotId: unknown, pinScale: number): [number, number] => {
  const [x, y] = (typeof spotId === "string" && spread.get(spotId)) || [0, 0];
  return [x * pinScale, y * pinScale];
};
