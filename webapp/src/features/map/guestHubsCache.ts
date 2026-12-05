import type { HubSummary } from "@shared/app/types";

// The topics a guest saw last time, so a returning guest's cached feed can
// paint at once instead of waiting for them. Public data only; members never
// read or write it.
const STORE = "bespotted.guestHubs.v1";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function readGuestHubs(now = Date.now()): HubSummary[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORE) ?? "null") as { savedAt?: number; hubs?: unknown } | null;
    if (!parsed || typeof parsed.savedAt !== "number" || now - parsed.savedAt > MAX_AGE_MS) return [];
    return Array.isArray(parsed.hubs) ? (parsed.hubs as HubSummary[]).filter((hub) => typeof hub?.id === "string") : [];
  } catch {
    return [];
  }
}

export function writeGuestHubs(hubs: HubSummary[], now = Date.now()) {
  try {
    if (hubs.length) window.localStorage.setItem(STORE, JSON.stringify({ savedAt: now, hubs }));
    else window.localStorage.removeItem(STORE);
  } catch {}
}
