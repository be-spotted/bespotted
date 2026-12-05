import {
  ANCHOR_FORCE_METERS,
  ANCHOR_MIN_INTERVAL_MS,
  FEED_ANCHOR_METERS,
  HELD_MAX_AGE_MS,
  SHARE_DECIMALS,
  WATCH_DISTANCE_METERS,
  hasMovedMeaningfully,
  type Coordinate,
} from "./locationLogic";

export type HeldFix = { position: Coordinate; fixedAt: number; exact: boolean };
export type FeedAnchor = { coordinate: Coordinate; at: number };
export type PositionState = { held: HeldFix | null; anchor: FeedAnchor | null };
export type FixInput = { coordinate: Coordinate; timestamp: number };
export type CommitOptions = {
  exact: boolean;
  force: boolean;
  now: number;
  feedScrolled: boolean;
};

export const EMPTY_POSITION: PositionState = { held: null, anchor: null };

const roundTo = (value: number) => Number(value.toFixed(SHARE_DECIMALS));

// Coordinates that leave the device (feed, hubs, place search) are rounded to
// about 110 m unless the person tapped locate. Distance labels stay exact.
export const shareable = (coordinate: Coordinate, exact: boolean): Coordinate =>
  exact ? coordinate : [roundTo(coordinate[0]), roundTo(coordinate[1])];

const anchorFor = (
  anchor: FeedAnchor | null,
  held: HeldFix,
  now: number,
  allowed: (moved500: boolean, moved100: boolean, aged: boolean) => boolean,
): FeedAnchor | null => {
  const coordinate = shareable(held.position, held.exact);
  if (!anchor) return { coordinate, at: now };
  const moved500 = hasMovedMeaningfully(anchor.coordinate, coordinate, FEED_ANCHOR_METERS);
  const moved100 = hasMovedMeaningfully(anchor.coordinate, coordinate, ANCHOR_FORCE_METERS);
  const aged = now - anchor.at >= ANCHOR_MIN_INTERVAL_MS;
  return allowed(moved500, moved100, aged) ? { coordinate, at: now } : anchor;
};

export function commitFix(
  state: PositionState,
  fix: FixInput,
  options: CommitOptions,
): PositionState {
  const held = state.held;
  if (!options.force && held && fix.timestamp < held.fixedAt) return state;
  const jitter =
    !options.force &&
    !!held &&
    !hasMovedMeaningfully(held.position, fix.coordinate, WATCH_DISTANCE_METERS);
  const nextHeld: HeldFix = jitter
    ? { ...held, fixedAt: Math.max(held.fixedAt, fix.timestamp) }
    : { position: fix.coordinate, fixedAt: fix.timestamp, exact: options.exact };
  const anchor = anchorFor(state.anchor, nextHeld, options.now, (moved500, moved100, aged) =>
    options.force ? moved100 : moved500 && aged && !options.feedScrolled,
  );
  return { held: nextHeld, anchor };
}

export function syncAnchor(state: PositionState, now: number): PositionState {
  if (!state.held) return state;
  const anchor = anchorFor(state.anchor, state.held, now, (_, moved100) => moved100);
  return anchor === state.anchor ? state : { ...state, anchor };
}

export function dropIfStale(state: PositionState, now: number): PositionState {
  return state.held && now - state.held.fixedAt > HELD_MAX_AGE_MS
    ? EMPTY_POSITION
    : state;
}

export const userPositionOf = (state: PositionState) => state.held?.position ?? null;
export const feedPositionOf = (state: PositionState) => state.anchor?.coordinate ?? null;
export const searchBiasOf = (state: PositionState) =>
  state.held ? shareable(state.held.position, state.held.exact) : null;
