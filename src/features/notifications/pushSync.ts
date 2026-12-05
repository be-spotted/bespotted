import type { PushApi, PushLocale, PushRegistration } from "../../lib/api/pushApi";
import {
  loadPushState,
  loadStoredPushState,
  savePushState,
  withPreference,
  type KeyValueStorage,
  type PushDeviceState,
  type PushPermission,
} from "./pushPreferences";

export type PushSyncError = "" | "unavailable" | "failed";

export type PushTarget = {
  userId: string;
  language: PushLocale;
  permission: PushPermission;
};

const TOKEN_TIMEOUT_MS = 20_000;

/** A device the backend can push to: an Expo token or a web push endpoint. */
export type PushDevice = {
  token: string;
  registration: (locale: PushLocale) => PushRegistration;
};

export type PushSyncDeps = {
  storage: KeyValueStorage;
  readDevice: () => Promise<PushDevice>;
  clearTray: () => Promise<void>;
  tokenTimeoutMs?: number;
  /** Web: another tab may have changed the stored state since the last task. */
  reloadBeforeEachTask?: boolean;
};

/**
 * One owner for the device push state. Every register and unregister runs in
 * one queue and reads the latest target and state when it runs, so a remount,
 * a logout or a toggle can never reorder requests or drop a server result.
 */
export function createPushSync(deps: PushSyncDeps) {
  let state: PushDeviceState | null = null;
  let loading: Promise<PushDeviceState> | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  let target: PushTarget = { userId: "", language: "pl", permission: "undetermined" };
  let api: PushApi | null = null;
  const listeners = new Set<(next: PushDeviceState) => void>();

  const persist = async (next: PushDeviceState) => {
    state = next;
    for (const listener of listeners) listener(next);
    await savePushState(deps.storage, next);
  };

  const load = () => {
    if (state) return Promise.resolve(state);
    loading ??= loadPushState(deps.storage).then(async (stored) => {
      if (state) return state;
      await persist({ ...stored, launches: stored.launches + 1 });
      return state ?? stored;
    });
    return loading;
  };

  // Web only: adopt what another tab stored. Unreadable or empty storage keeps
  // the in-memory state, so a failed write can never flip push off silently.
  const refresh = async () => {
    if (!deps.reloadBeforeEachTask || !state) return;
    const stored = await loadStoredPushState(deps.storage);
    if (!stored) return;
    const next = { ...stored, launches: Math.max(stored.launches, state.launches) };
    if (JSON.stringify(next) === JSON.stringify(state)) return;
    state = next;
    for (const listener of listeners) listener(next);
  };

  const run = <T>(task: () => Promise<T>) => {
    const fresh = async () => {
      await refresh();
      return task();
    };
    const next = queue.then(fresh, fresh);
    queue = next.catch(() => undefined);
    return next;
  };

  const sync = async (): Promise<PushSyncError> => {
    let current = await load();
    const { userId, language, permission } = target;
    if (current.lastUserId !== userId) {
      if (current.lastUserId) await deps.clearTray().catch(() => undefined);
      await persist({ ...current, lastUserId: userId });
      current = state ?? current;
    }
    const wanted =
      Boolean(userId) && current.users[userId]?.enabled === true && permission === "granted";
    const registered = current.registeredToken;
    if (!api) return "";
    if (!wanted) {
      if (!registered) return "";
      try {
        await api.unregister({ token: registered.value });
        await persist({ ...(state ?? current), registeredToken: null });
      } catch {
        // Kept for the next sync; a later register of this device also moves it.
      }
      return "";
    }
    let device: PushDevice;
    try {
      device = await withTimeout(deps.readDevice(), deps.tokenTimeoutMs ?? TOKEN_TIMEOUT_MS);
    } catch {
      return "unavailable";
    }
    const token = device.token;
    if (registered && registered.value !== token) {
      await api.unregister({ token: registered.value }).catch(() => undefined);
    }
    // The API reads the current session when it sends. If the account, the
    // permission or (on web) another tab's choice changed during the awaits
    // above, the next queued sync owns it.
    if (target.userId !== userId || target.permission !== "granted") return "";
    await refresh();
    if (state && state.users[userId]?.enabled !== true) return "";
    try {
      await api.register(device.registration(language));
    } catch {
      return "failed";
    }
    await persist({ ...(state ?? current), registeredToken: { value: token, userId } });
    return "";
  };

  return {
    load,
    getState: () => state,
    subscribe: (listener: (next: PushDeviceState) => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setTarget: (next: PushTarget, nextApi: PushApi) => {
      target = next;
      api = nextApi;
      return run(sync);
    },
    decide: (userId: string, enabled: boolean, next: PushTarget, nextApi: PushApi) => {
      target = next;
      api = nextApi;
      return run(async () => {
        const current = await load();
        await persist(withPreference(current, userId, enabled, new Date()));
        return sync();
      });
    },
  };
}


function withTimeout<T>(promise: Promise<T>, ms: number) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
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
