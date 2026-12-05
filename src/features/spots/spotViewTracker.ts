import type { Spot } from "../../app/types";
import type { SpotViewsInput } from "../../lib/api/types";
import { isLocalOnlySpot } from "./storage";

const IMPRESSION_FLUSH_MS = 1500;
const OPEN_FLUSH_MS = 300;
const MAX_BATCH_SIZE = 25;

export type TrackableSpot = Pick<Spot, "id" | "mine">;

export type SpotViewTrackerOptions = {
  enabled: boolean;
  send: (batch: SpotViewsInput) => Promise<void> | void;
};

export function createSpotViewTracker({ enabled, send }: SpotViewTrackerOptions) {
  const sentImpressions = new Set<string>();
  const sentOpens = new Set<string>();
  const pendingImpressions = new Set<string>();
  const pendingOpens = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let active = enabled;

  const clearTimer = () => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
  };

  const flush = () => {
    clearTimer();
    if (!active || (!pendingImpressions.size && !pendingOpens.size)) {
      pendingImpressions.clear();
      pendingOpens.clear();
      return;
    }
    const impressions = [...pendingImpressions];
    const opens = [...pendingOpens];
    pendingImpressions.clear();
    pendingOpens.clear();
    for (const id of impressions) sentImpressions.add(id);
    for (const id of opens) sentOpens.add(id);
    void Promise.resolve(
      send({
        ...(impressions.length ? { impressions } : null),
        ...(opens.length ? { opens } : null),
      }),
    ).catch(() => undefined);
  };

  const schedule = (delayMs: number) => {
    if (pendingImpressions.size + pendingOpens.size >= MAX_BATCH_SIZE) {
      flush();
      return;
    }
    if (timer !== null) {
      if (delayMs > OPEN_FLUSH_MS) return;
      clearTimer();
    }
    timer = setTimeout(flush, delayMs);
  };

  const canTrack = (spot: TrackableSpot) =>
    active && !!spot.id && !spot.mine && !isLocalOnlySpot(spot);

  return {
    recordImpression: (spot: TrackableSpot) => {
      if (!canTrack(spot)) return;
      if (sentImpressions.has(spot.id) || pendingImpressions.has(spot.id)) return;
      pendingImpressions.add(spot.id);
      schedule(IMPRESSION_FLUSH_MS);
    },
    recordOpen: (spot: TrackableSpot) => {
      if (!canTrack(spot)) return;
      if (sentOpens.has(spot.id) || pendingOpens.has(spot.id)) return;
      pendingOpens.add(spot.id);
      schedule(OPEN_FLUSH_MS);
    },
    flush,
    setEnabled: (next: boolean) => {
      active = next;
    },
    dispose: () => {
      flush();
      active = false;
    },
  };
}

export type SpotViewTracker = ReturnType<typeof createSpotViewTracker>;
