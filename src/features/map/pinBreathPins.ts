import { isEventRunning } from "../spots/eventTime";
import { pinBreathMotion } from "../../ui/tokens/pinBreathMotion";

/** The pins that breathe: meetups running at `now`, the first few of them. */
export const breathingPins = <T extends Parameters<typeof isEventRunning>[0]>(pins: readonly T[], now: number): T[] =>
  pins.filter((spot) => isEventRunning(spot, now)).slice(0, pinBreathMotion.maxPins);

// Where a breath that began at time 0 is at `now`, as an animation delay, so
// every ring is in step and a ring made again goes on instead of starting over.
export const breathDelayMs = (now: number) => -(now % (pinBreathMotion.halfMs * 2));
