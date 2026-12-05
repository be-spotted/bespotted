import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useSafeAreaFrame } from "react-native-safe-area-context";
import { Easing, cancelAnimation, runOnJS, useSharedValue, withDelay, withTiming, type SharedValue } from "react-native-reanimated";

import { sheetGrowMotion } from "../tokens/sheetGrowMotion";
import { sheetPullMotion } from "../tokens/sheetPullMotion";
import { backMsAfter } from "../motion/sheetGrowMath";
import { bsEasing, useMotion } from "../motion/motion";
import type { BackLead } from "../motion/backLead";
import { claimGrowLead, type GrowLead } from "../motion/growLead";
import { goingBack, liveBox, markGoingBack, takeOrigin, tapPending, type OriginBox, type TapOrigin } from "../motion/tapOrigin";
import { CSS_EASE_OUT } from "../motion/useEnter";

// webapp/src/ui/Sheet.tsx: a screen with no tap behind it rises 24dp from
// half opacity in 200ms and falls the same way when closed.
const RISE = { ms: 200, px: 24, fromOpacity: 0.5 } as const;
// Past an animation's own time the screen takes its final look as a plain
// value, so it settles even when the last frames never land (device test 2
// G08: a post opened under the share sheet stayed half open).
const SETTLE_GRACE_MS = 80;
const riseEasing = Easing.bezier(CSS_EASE_OUT[0], CSS_EASE_OUT[1], CSS_EASE_OUT[2], CSS_EASE_OUT[3]);
const linear = Easing.linear;

export type SheetGrow = {
  // The control the screen grew out of, in the window; null when it rose.
  box: SharedValue<OriginBox | null>;
  // How much of the window it is, from the control (0) to the screen (1).
  share: SharedValue<number>;
  // A screen without a control rises, follows a pull and falls by this.
  drop: SharedValue<number>;
  alpha: SharedValue<number>;
  width: SharedValue<number>;
  height: SharedValue<number>;
  // A pull let go short of going back: the screen comes back whole.
  settle: () => void;
};

function openFrom(grow: Omit<SheetGrow, "settle">, origin: TapOrigin | null) {
  const { ms, fadeMs } = sheetGrowMotion;
  grow.box.value = origin?.box ?? null;
  if (origin) {
    grow.drop.value = 0;
    grow.share.value = 0;
    grow.alpha.value = 0;
    grow.share.value = withTiming(1, { duration: ms, easing: bsEasing });
    grow.alpha.value = withTiming(1, { duration: fadeMs, easing: linear });
    return ms;
  }
  grow.share.value = 1;
  grow.drop.value = RISE.px;
  grow.alpha.value = RISE.fromOpacity;
  grow.drop.value = withTiming(0, { duration: RISE.ms, easing: riseEasing });
  grow.alpha.value = withTiming(1, { duration: RISE.ms, easing: riseEasing });
  return RISE.ms;
}

function whole(grow: Omit<SheetGrow, "settle">) {
  for (const value of [grow.share, grow.drop, grow.alpha]) cancelAnimation(value);
  grow.share.value = 1;
  grow.drop.value = 0;
  grow.alpha.value = 1;
}

type Opening = {
  // The control it grows out of; null when it rises or shows at once.
  origin: TapOrigin | null;
  still: boolean;
  // A grow the tap already started: the screen takes its box and share.
  lead: GrowLead | null;
  // Opened again while it shrank.
  again: boolean;
};

function firstOpening(reduced: boolean): Opening {
  if (reduced || goingBack()) return { origin: null, still: true, lead: null, again: false };
  const tapped = takeOrigin();
  return { origin: tapped, still: false, lead: tapped ? claimGrowLead() : null, again: false };
}

// From a new tap it grows again, else it comes back whole. It keeps the box
// and share it shrinks by: a plate the tap started gives way.
function openingAgain(reduced: boolean, before: Opening): Opening {
  const origin = reduced ? null : takeOrigin();
  const tapLead = origin ? claimGrowLead() : null;
  if (tapLead) tapLead.plate.value = 0;
  return { origin, still: false, lead: before.lead, again: true };
}

// A phone screen grows out of what was tapped and shrinks back into it
// (docs/UI_GUIDELINES.md "Motion and feedback", sheetGrowMotion.ts). All of
// it is transform and opacity on the UI thread; React only says when the
// screen opens and when it closes. `closing` keeps the screen mounted while
// it shrinks; `onClosed` lets it go. A screen kept mounted while hidden opens
// again each time `closing` turns false after `onClosed`. With `backLead`,
// Back starts the shrink before React renders `closing`.
export function useSheetGrow({ closing = false, onClosed, backLead }: { closing?: boolean; onClosed?: () => void; backLead?: BackLead }): SheetGrow {
  const { reduced } = useMotion();
  const { width: windowWidth, height: windowHeight } = useSafeAreaFrame();
  const opening = useRef<Opening | null>(null);
  const wasOpen = useRef(false);
  const closed = useRef(false);
  if (!closing && !wasOpen.current) {
    const before = opening.current;
    opening.current = before && !closed.current ? openingAgain(reduced, before) : firstOpening(reduced);
  }
  wasOpen.current = !closing;
  const current = opening.current;
  const first = useRef(current).current;
  const ownBox = useSharedValue<OriginBox | null>(first?.origin?.box ?? null);
  const ownShare = useSharedValue(first?.origin ? 0 : 1);
  const box = current?.lead?.box ?? ownBox;
  const share = current?.lead?.share ?? ownShare;
  const drop = useSharedValue(first && !first.origin && !first.still ? RISE.px : 0);
  // Mounted hidden, it shows nothing until it opens.
  const alpha = useSharedValue(!first ? 0 : first.still ? 1 : first.origin ? 0 : RISE.fromOpacity);
  const width = useSharedValue(windowWidth);
  const height = useSharedValue(windowHeight);
  const values = { box, share, drop, alpha, width, height };
  const latest = useRef({ values, onClosed, reduced, closing });
  latest.current = { values, onClosed, reduced, closing };

  useEffect(() => {
    width.value = windowWidth;
    height.value = windowHeight;
  }, [height, width, windowHeight, windowWidth]);

  const settleAfter = (ms: number) =>
    setTimeout(() => {
      if (!latest.current.closing) whole(latest.current.values);
    }, ms + SETTLE_GRACE_MS);

  const backStarted = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!current) return;
    backStarted.current = null;
    closed.current = false;
    const grow = latest.current.values;
    if (current.still || (current.again && !current.origin)) {
      whole(grow);
      return;
    }
    const { lead } = current;
    let ms: number;
    if (lead && !current.again) {
      // Over the plate the screen only fades in; the plate goes once it is in.
      grow.drop.value = 0;
      grow.alpha.value = 0;
      grow.alpha.value = withTiming(1, { duration: sheetGrowMotion.fadeMs, easing: linear });
      lead.plate.value = withDelay(sheetGrowMotion.fadeMs, withTiming(0, { duration: 0 }));
      ms = sheetGrowMotion.ms;
    } else {
      ms = openFrom(grow, current.origin);
    }
    const timer = settleAfter(ms);
    return () => clearTimeout(timer);
  }, [current]);

  const finish = () => {
    if (closed.current) return;
    closed.current = true;
    latest.current.onClosed?.();
  };
  // Starts going back; how long it takes, or null with reduced motion.
  const goBack = () => {
    const grow = latest.current.values;
    if (latest.current.reduced) return null;
    const from = opening.current?.origin ?? null;
    const pulled = from ? 1 - grow.share.value : Math.min(1, grow.drop.value / Math.max(1, grow.height.value));
    const ms = backMsAfter(pulled);
    const ended = (finished?: boolean) => {
      "worklet";
      if (finished) runOnJS(finish)();
    };
    if (from) {
      grow.box.value = liveBox(from);
      grow.share.value = withTiming(0, { duration: ms, easing: bsEasing }, ended);
      grow.alpha.value = withDelay(ms - sheetGrowMotion.fadeMs, withTiming(0, { duration: sheetGrowMotion.fadeMs, easing: linear }));
    } else {
      grow.drop.value = withTiming(grow.drop.value + RISE.px, { duration: ms, easing: bsEasing }, ended);
      grow.alpha.value = withTiming(0, { duration: ms, easing: bsEasing });
    }
    return ms;
  };

  useEffect(() => {
    if (!backLead) return;
    const start = () => {
      if (latest.current.closing || backStarted.current !== null) return;
      markGoingBack();
      backStarted.current = goBack();
    };
    backLead.set(start);
    return () => backLead.clear(start);
  }, [backLead]);

  useEffect(() => {
    if (!closing || !opening.current || closed.current) return;
    let ms = backStarted.current;
    if (ms === null) {
      // A new tap may be opening another screen; otherwise this is Back.
      if (!tapPending()) markGoingBack();
      ms = goBack();
    }
    if (ms === null) {
      finish();
      return;
    }
    const timer = setTimeout(finish, ms + SETTLE_GRACE_MS);
    return () => clearTimeout(timer);
  }, [closing]);

  return useMemo(
    () => ({
      box,
      share,
      drop,
      alpha,
      width,
      height,
      settle: () => {
        const { settleMs } = sheetPullMotion;
        share.value = withTiming(1, { duration: settleMs, easing: bsEasing });
        drop.value = withTiming(0, { duration: settleMs, easing: bsEasing });
      },
    }),
    [alpha, box, drop, height, share, width],
  );
}
