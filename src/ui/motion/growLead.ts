import { Easing, makeMutable, withTiming, type SharedValue } from "react-native-reanimated";

import { sheetGrowMotion } from "../tokens/sheetGrowMotion";
import { bsEasing } from "./motion";
import type { OriginBox } from "./tapOrigin";

// The start of a screen's grow, run on the UI thread from the tap itself: a
// plain surface of the screen's colour grows out of the control at once,
// while the screen is still being rendered. The screen takes over the same
// box and share when it mounts (useSheetGrow) and fades in over the plate,
// so the wait for its first frame is covered by the grow it would have had.
export type GrowLead = {
  box: SharedValue<OriginBox | null>;
  share: SharedValue<number>;
  // The plate's own opacity; the screen fades in with its own.
  plate: SharedValue<number>;
};

const makeLead = (): GrowLead => ({ box: makeMutable<OriginBox | null>(null), share: makeMutable(1), plate: makeMutable(0) });

// Two, so a screen still shrinking keeps its values while the next tap grows.
export const GROW_LEADS: readonly GrowLead[] = [makeLead(), makeLead()];

let enabled = false;
let turn = 0;
let pending: { lead: GrowLead; timer: ReturnType<typeof setTimeout> } | null = null;

// Off with reduced motion: the screen then only appears (useSheetGrow).
export function setGrowLeadEnabled(on: boolean) {
  enabled = on;
}

const drop = (lead: GrowLead) => {
  lead.plate.value = withTiming(0, { duration: sheetGrowMotion.fadeMs, easing: Easing.linear });
};

// Starts the grow of the screen this tap opens; `onUnclaimed` runs when no
// screen took it over in time, after the plate went away.
export function startGrowLead(box: OriginBox, onUnclaimed?: () => void): boolean {
  if (!enabled) return false;
  if (pending) {
    clearTimeout(pending.timer);
    drop(pending.lead);
  }
  const lead = GROW_LEADS[turn];
  turn = (turn + 1) % GROW_LEADS.length;
  lead.box.value = box;
  lead.share.value = 0;
  lead.share.value = withTiming(1, { duration: sheetGrowMotion.ms, easing: bsEasing });
  lead.plate.value = 0;
  lead.plate.value = withTiming(1, { duration: sheetGrowMotion.fadeMs, easing: Easing.linear });
  const timer = setTimeout(() => {
    if (pending?.lead !== lead) return;
    pending = null;
    drop(lead);
    onUnclaimed?.();
  }, sheetGrowMotion.claimMs);
  pending = { lead, timer };
  return true;
}

// The grow a screen opening now takes over, once.
export function claimGrowLead(): GrowLead | null {
  if (!pending) return null;
  clearTimeout(pending.timer);
  const { lead } = pending;
  pending = null;
  return lead;
}
