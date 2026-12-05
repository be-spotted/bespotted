import { parseOperationalFlags, type OperationalFlags } from "@shared/lib/featureFlags";

const KEY = "bespotted.runtimeFlags.v1";

// The last runtime switches the API gave, so a load that cannot reach it
// keeps what the person had (Messages in the rail) instead of the defaults.
export const readStoredFlags = (): OperationalFlags | null => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? parseOperationalFlags(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
};

export const storeFlags = (flags: OperationalFlags) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(flags));
  } catch {
    // Private mode or a full store: the next load asks the API again.
  }
};
