export const Accuracy = { Balanced: 3 };

export const control = {
  services: true,
  permission: { granted: true, canAskAgain: true },
  lastKnown: () => null,
  pendingCurrent: [],
  watchers: [],
  calls: { watchRemoved: 0, permissionRequests: 0 },
};

export function resetControl() {
  control.services = true;
  control.permission = { granted: true, canAskAgain: true };
  control.lastKnown = () => null;
  control.pendingCurrent = [];
  control.watchers = [];
  control.calls = { watchRemoved: 0, permissionRequests: 0 };
}

export const hasServicesEnabledAsync = async () => control.services;
export const getForegroundPermissionsAsync = async () => control.permission;
export const requestForegroundPermissionsAsync = async () => {
  control.calls.permissionRequests += 1;
  return control.permission;
};
export const getLastKnownPositionAsync = async (options) => control.lastKnown(options);
export const getCurrentPositionAsync = () =>
  new Promise((resolve, reject) => control.pendingCurrent.push({ resolve, reject }));
export const watchPositionAsync = async (_options, onLocation) => {
  control.watchers.push(onLocation);
  return {
    remove() {
      control.calls.watchRemoved += 1;
      control.watchers = control.watchers.filter((watcher) => watcher !== onLocation);
    },
  };
};
