// The silent first location fix, started as soon as the bundle runs, under the
// boot splash. When it lands before the map screen mounts, the first feed
// request already carries the position and the list paints once, in its
// final order. Only when the permission is already granted: no prompt here.

export type BootFix = [number, number];

type BootLocationState =
  | { kind: "pending" }
  | { kind: "settled"; fix: BootFix | null };

let state: BootLocationState = { kind: "pending" };
let started = false;
const listeners = new Set<() => void>();

const settle = (fix: BootFix | null) => {
  if (state.kind === "settled") return;
  state = { kind: "settled", fix };
  listeners.forEach((listener) => listener());
};

export function startBootLocation() {
  if (started) return;
  started = true;
  if (!navigator.permissions || !navigator.geolocation) return settle(null);
  navigator.permissions
    .query({ name: "geolocation" })
    .then((status) => {
      if (status.state !== "granted") return settle(null);
      navigator.geolocation.getCurrentPosition(
        (position) => settle([position.coords.longitude, position.coords.latitude]),
        () => settle(null),
        { enableHighAccuracy: false, maximumAge: 120000, timeout: 12000 },
      );
    })
    .catch(() => settle(null));
}

// undefined while the answer is still on its way.
export function bootFix(): BootFix | null | undefined {
  if (!started) startBootLocation();
  return state.kind === "settled" ? state.fix : undefined;
}

export function onBootFix(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
