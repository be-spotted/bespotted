export type Coordinate = [number, number];

export type LocationFailure =
  | "denied"
  | "blocked"
  | "servicesOff"
  | "timeout"
  | "unavailable";

export type LocationStatus = "idle" | "locating" | "ok" | LocationFailure;

export type PermissionState = "granted" | "denied" | "blocked";

export const LOCATE_TIMEOUT_MS = 10_000;
export const SILENT_FIX_TIMEOUT_MS = 8_000;
export const LAST_KNOWN_MAX_AGE_MS = 120_000;
export const LAST_KNOWN_MAX_ACCURACY_METERS = 500;
export const LAST_KNOWN_FALLBACK_ACCURACY_METERS = 2000;
export const LAST_KNOWN_FALLBACK_MAX_AGE_MS = 60 * 60_000;
export const WATCH_DISTANCE_METERS = 75;
export const WATCH_TIME_INTERVAL_MS = 60_000;
export const FEED_ANCHOR_METERS = 500;
export const VIEW_MOVED_METERS = 100;
export const DRAFT_MOVED_METERS = 2;
export const REDUNDANT_FIX_METERS = 30;
export const ANCHOR_MIN_INTERVAL_MS = 5 * 60_000;
export const ANCHOR_FORCE_METERS = 100;
export const HELD_MAX_AGE_MS = LAST_KNOWN_FALLBACK_MAX_AGE_MS;
export const SHARE_DECIMALS = 3;
export const FIRST_FIX_WAIT_MS = 1_000;
export const FEED_SCROLLED_PX = 40;

export const LOCATION_FAILURE_COPY_KEY = {
  denied: "locationDenied",
  blocked: "locationBlocked",
  servicesOff: "locationServicesOff",
  timeout: "locationTimeout",
  unavailable: "locationUnavailable",
} as const satisfies Record<LocationFailure, string>;

export const LOCATION_FAILURE_REASON = {
  denied: "permission_denied",
  blocked: "permission_blocked",
  servicesOff: "services_disabled",
  timeout: "timeout",
  unavailable: "unavailable",
} as const satisfies Record<LocationFailure, string>;

export class LocationTimeoutError extends Error {
  constructor() {
    super("Location request timed out");
    this.name = "LocationTimeoutError";
  }
}

export function isValidCoordinate(value: readonly number[] | null | undefined) {
  return (
    !!value &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1]) &&
    Math.abs(value[0]) <= 180 &&
    Math.abs(value[1]) <= 90 &&
    !(value[0] === 0 && value[1] === 0)
  );
}

export function distanceMeters(a: Coordinate, b: Coordinate) {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function hasMovedMeaningfully(
  previous: Coordinate | null,
  next: Coordinate,
  minMeters: number,
) {
  return !previous || distanceMeters(previous, next) >= minMeters;
}

export function classifyPermission(permission: {
  granted: boolean;
  canAskAgain?: boolean;
}): PermissionState {
  if (permission.granted) return "granted";
  return permission.canAskAgain === false ? "blocked" : "denied";
}

export function classifyFailure(error: unknown): "timeout" | "unavailable" {
  if (error instanceof LocationTimeoutError) return "timeout";
  const text =
    error instanceof Error
      ? `${(error as { code?: unknown }).code ?? ""} ${error.message}`
      : String(error);
  return /time(d)?[ _-]?out/i.test(text) ? "timeout" : "unavailable";
}

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new LocationTimeoutError()), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export type ViewSnapshot = {
  centers: Coordinate[];
  draft: Coordinate;
  placing: boolean;
  interactionEpoch: number;
};

export type FixEffect = { moveCamera: boolean; moveDraft: boolean };

export const NO_FIX_EFFECT: FixEffect = { moveCamera: false, moveDraft: false };

// Only a fix answering an explicit locate tap may move the camera, and only
// while the person has left the map, the pin and the open sheet alone since the
// tap. Only a fresh fix may move the draft pin: a last known position can be
// minutes old and must never place a post. While placing, non-fresh fixes
// move nothing so the camera stays on the pin. Watch, startup and foreground
// fixes are never explicit.
export function decideFixEffect(
  explicit: boolean,
  started: ViewSnapshot,
  now: ViewSnapshot,
  fresh: boolean,
): FixEffect {
  if (!explicit) return NO_FIX_EFFECT;
  const nowCenter = now.centers[0];
  const untouched =
    started.interactionEpoch === now.interactionEpoch &&
    started.placing === now.placing &&
    (!nowCenter ||
      started.centers.some(
        (center) => distanceMeters(center, nowCenter) <= VIEW_MOVED_METERS,
      )) &&
    distanceMeters(started.draft, now.draft) <= DRAFT_MOVED_METERS;
  if (!untouched) return NO_FIX_EFFECT;
  if (now.placing && !fresh) return NO_FIX_EFFECT;
  return { moveCamera: true, moveDraft: now.placing };
}

// After our own camera move the map centre lags behind the animation, so
// either the old or the new centre counts as untouched. Any other centre, a
// gesture, a search, an opened spot or a pin edit cancels later fixes.
export function snapshotAfterMove(
  snapshot: ViewSnapshot,
  target: Coordinate,
  effect: FixEffect,
): ViewSnapshot {
  return {
    ...snapshot,
    centers: effect.moveCamera ? [...snapshot.centers, target] : snapshot.centers,
    draft: effect.moveDraft ? target : snapshot.draft,
  };
}
