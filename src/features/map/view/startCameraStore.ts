import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Linking from "expo-linking";

import type { BespottedApi } from "../../../lib/api/client";
import { spotIdFromDeepLink } from "../../../lib/config";
import type { FeedArea } from "../feed/feedArea";
import { lastKnownFix, readAccess } from "../location/locationProvider";
import {
  DEFAULT_START,
  decideFromPosition,
  nearLaunchCity,
  openingCamera,
  parseStoredCamera,
  startCameraArea,
  parseStoredPoint,
  storedCameraText,
  storedPointText,
  type StartCamera,
  type StartCity,
  type StoredCamera,
} from "../startCamera";

// The same keys and waits as the web (webapp startCameraStore.ts).
const CAMERA_KEY = "bespotted.map.camera.v1";
const FIX_KEY = "bespotted.map.lastFix.v1";
// A first visit reads a position the device already holds, never a new fix.
const CACHED_FIX_MS = 300;
const CACHED_FIX_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const CACHED_FIX_ACCURACY_M = 5000;
// Far from the launch city the map waits this long in all for the counts.
const FAR_START_WAIT_MS = 1000;

// `size`: the app's own frame, which the map fills.
export type StartInput = { api: BespottedApi; demo: boolean; readOnlyGuest: boolean; size: { width: number; height: number } };
export type StartDecision = StartCamera & { feedArea: FeedArea | null };

const read = (key: string) => AsyncStorage.getItem(key).catch(() => null);
const write = (key: string, value: string) => void AsyncStorage.setItem(key, value).catch(() => undefined);

export const storeLastCamera = (camera: StoredCamera) => write(CAMERA_KEY, storedCameraText(camera));
export const storeLastFix = (point: [number, number]) => write(FIX_KEY, storedPointText(point));
export const readLastFix = async () => parseStoredPoint(await read(FIX_KEY));

const within = <T>(promise: Promise<T>, ms: number, fallback: T) =>
  Promise.race([promise, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);

async function cachedFix(): Promise<[number, number] | null> {
  const access = await readAccess(false).catch(() => null);
  if (!access?.servicesEnabled || access.permission !== "granted") return null;
  return (await lastKnownFix(CACHED_FIX_MAX_AGE_MS, CACHED_FIX_ACCURACY_M))?.coordinate ?? null;
}

// The feed starts on the place the map starts at: the area of a stored camera
// or of the nearest city, measured on the app's frame before the map has a size.
// Around the person it needs no area.
export function startFeedArea(start: StartCamera, size: { width: number; height: number }): FeedArea | null {
  if (start.source !== "last-camera" && start.source !== "nearest-city") return null;
  return startCameraArea(start, size);
}

async function decide({ api, demo, readOnlyGuest }: StartInput): Promise<StartCamera> {
  const [initialUrl, camera, fix] = await Promise.all([
    Linking.getInitialURL().catch(() => null),
    read(CAMERA_KEY),
    read(FIX_KEY),
  ]);
  const opening = openingCamera({
    deepLink: !!initialUrl && spotIdFromDeepLink(initialUrl) !== null,
    lastCamera: parseStoredCamera(camera),
    lastFix: parseStoredPoint(fix),
  });
  if (!opening.decide || demo) return opening;
  const startedAt = Date.now();
  const position = await within(cachedFix(), CACHED_FIX_MS, null);
  if (!position) return DEFAULT_START;
  if (nearLaunchCity(position)) return decideFromPosition(position, null);
  const left = Math.max(0, FAR_START_WAIT_MS - (Date.now() - startedAt));
  const cities: StartCity[] | null = await within(
    api.spots.cities({}, { guest: readOnlyGuest }).then(
      (page) => page.cities,
      () => null,
    ),
    left,
    null,
  );
  return cities ? decideFromPosition(position, cities) : DEFAULT_START;
}

let decision: Promise<StartDecision> | null = null;
let lastRest: StoredCamera | null = null;

// Where the map rests, for a screen Android builds again in the same run (a
// new system font size): it comes back here, not to where the run started.
export const rememberRest = (camera: StoredCamera) => {
  lastRest = camera;
};

// Where this run's map starts, decided once, so the map and the feed start on
// the same place. A returning person's map starts at the camera they last
// looked at; only a first run decides from a position.
export function startDecision(input: StartInput): Promise<StartDecision> {
  if (lastRest) {
    const start: StartCamera = { source: "last-camera", ...lastRest };
    return Promise.resolve({ ...start, feedArea: startFeedArea(start, input.size) });
  }
  decision ??= decide(input).then(
    (start) => ({ ...start, feedArea: startFeedArea(start, input.size) }),
    () => ({ ...DEFAULT_START, feedArea: null }),
  );
  return decision;
}
