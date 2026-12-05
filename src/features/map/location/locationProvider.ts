import * as Location from "expo-location";

import {
  classifyPermission,
  isValidCoordinate,
  withTimeout,
  WATCH_DISTANCE_METERS,
  WATCH_TIME_INTERVAL_MS,
  type Coordinate,
  type PermissionState,
} from "./locationLogic";

export type Fix = { coordinate: Coordinate; timestamp: number };

export type LocationAccess = {
  servicesEnabled: boolean;
  permission: PermissionState;
};

const toFix = (location: Location.LocationObject | null): Fix | null => {
  if (!location) return null;
  const coordinate: Coordinate = [
    location.coords.longitude,
    location.coords.latitude,
  ];
  return isValidCoordinate(coordinate)
    ? { coordinate, timestamp: location.timestamp }
    : null;
};

export async function readAccess(allowPrompt: boolean): Promise<LocationAccess> {
  const servicesEnabled = await Location.hasServicesEnabledAsync().catch(
    () => true,
  );
  if (!servicesEnabled) return { servicesEnabled, permission: "denied" };
  let permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted && allowPrompt && permission.canAskAgain !== false) {
    permission = await Location.requestForegroundPermissionsAsync();
  }
  return { servicesEnabled, permission: classifyPermission(permission) };
}

export async function lastKnownFix(
  maxAgeMs: number,
  requiredAccuracy: number,
): Promise<Fix | null> {
  try {
    return toFix(
      await Location.getLastKnownPositionAsync({
        maxAge: maxAgeMs,
        requiredAccuracy,
      }),
    );
  } catch {
    return null;
  }
}

export async function currentFix(
  timeoutMs: number,
  allowSettingsDialog: boolean,
): Promise<Fix> {
  const fix = toFix(
    await withTimeout(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
        mayShowUserSettingsDialog: allowSettingsDialog,
      }),
      timeoutMs,
    ),
  );
  if (!fix) throw new Error("Location fix was not usable");
  return fix;
}

export async function watchFixes(onFix: (fix: Fix) => void) {
  return Location.watchPositionAsync(
    {
      accuracy: Location.Accuracy.Balanced,
      distanceInterval: WATCH_DISTANCE_METERS,
      mayShowUserSettingsDialog: false,
      timeInterval: WATCH_TIME_INTERVAL_MS,
    },
    (location) => {
      const fix = toFix(location);
      if (fix) onFix(fix);
    },
    () => {},
  );
}
