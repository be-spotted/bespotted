import {
  decideFixEffect,
  snapshotAfterMove,
  type Coordinate,
  type FixEffect,
  type ViewSnapshot,
} from "./locationLogic";

// One explicit locate request. Holds the view as the person left it at the
// tap, so every fix of the request is judged against the same reference.
export function createFixSession(initial: ViewSnapshot) {
  let started = initial;
  return {
    rearm(snapshot: ViewSnapshot) {
      started = snapshot;
    },
    apply(now: ViewSnapshot, target: Coordinate, fresh: boolean): FixEffect {
      const effect = decideFixEffect(true, started, now, fresh);
      started = snapshotAfterMove(started, target, effect);
      return effect;
    },
    isStale(now: ViewSnapshot) {
      return !decideFixEffect(true, started, now, true).moveCamera;
    },
  };
}

export type FixSession = ReturnType<typeof createFixSession>;
