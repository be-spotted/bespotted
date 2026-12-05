import type { Map as MaplibreMap, MapSourceDataEvent } from "maplibre-gl";

import type { MarkerAnchor, MotionKind, TransitionMode } from "@shared/features/map/groupTransitionPlan";

import { SPOT_SOURCE_ID } from "./mapLayers";
import { motionTokens, prefersReducedMotion } from "./motionTokens";
import { createHiddenMarkers, type HideTarget } from "./hiddenMarkers";
import { pinOutMotion } from "@shared/ui/tokens/pinOutMotion";

import { pinOutFrame } from "@shared/features/map/pinExpiry";
import { createTransitionOverlay, type CopyFrame } from "./transitionOverlay";

export type { HideTarget } from "./hiddenMarkers";

export type CopySpec = {
  identity: string;
  // The marker on the other side it comes from or goes to.
  relative: string | null;
  side: "before" | "after";
  kind: MotionKind;
  image: string;
  from: MarkerAnchor;
  to: MarkerAnchor;
  hide: HideTarget;
  spotId: string | null;
  // How much of the real marker shows (dimmed behind an open pin, placing).
  opacity: number;
  // It does not fade where it is: it goes out, scaled from its tip.
  out: boolean;
};

export type TransitionStart = {
  mode: Exclude<TransitionMode, "none">;
  copies: CopySpec[];
  // The real markers of the layout now shown, by identity: a copy still flying
  // from an earlier transition hides the one it lands on.
  targets: Map<string, HideTarget>;
  // New data reaches the map only after its worker, so the copies hold their
  // last frame until it is drawn.
  waitForData: boolean;
};

// Spots whose pin is a copy right now: the open pin and notes leave them alone.
export type GroupTransit = {
  has: (spotId: string) => boolean;
  subscribe: (listener: () => void) => () => void;
};

type Copy = {
  spec: CopySpec;
  from: MarkerAnchor;
  to: MarkerAnchor;
  alphaFrom: number;
  alphaTo: number;
  start: number;
  duration: number;
  hide: HideTarget;
  done: boolean;
};

const DATA_FALLBACK_MS = 400;

const END_ALPHA: Record<MotionKind, number> = { split: 1, merge: 0, move: 1, appear: 1, disappear: 0 };

// Children show at once as they leave and stay until they reach their parent;
// a parent fades under them.
const weightOf = (copy: Copy, share: number) => {
  switch (copy.spec.kind) {
    case "split":
      return Math.min(1, share * 2);
    case "merge":
      return share ** 3;
    default:
      return share;
  }
};

const lerp = (from: number, to: number, share: number) => from + (to - from) * share;

const anchorAt = (from: MarkerAnchor, to: MarkerAnchor, share: number): MarkerAnchor => ({
  latitude: lerp(from.latitude, to.latitude, share),
  longitude: lerp(from.longitude, to.longitude, share),
  offset: [lerp(from.offset[0], to.offset[0], share), lerp(from.offset[1], to.offset[1], share)],
});

// Copies of the markers that move while groups split or merge, drawn over the
// map and re-projected every frame, so they follow a zoom in progress. The real
// markers stay hidden meanwhile, and come back in the frame the copies go.
export function createGroupTransitions(map: MaplibreMap, pinScale: () => number) {
  const overlay = createTransitionOverlay(map);
  const hidden = createHiddenMarkers(map);
  const listeners = new Set<() => void>();
  let copies: Copy[] = [];
  let transit = new Set<string>();
  let frame = 0;
  let renderedAt = -1;
  let releasePending = false;
  let waitingForData = false;
  let dataTimer: ReturnType<typeof setTimeout> | undefined;
  let landFrame = 0;

  const ease = () => motionTokens().ease;

  const progressOf = (copy: Copy, now: number) => ease()(Math.min(1, Math.max(0, (now - copy.start) / copy.duration)));

  const stateOf = (copy: Copy, now: number) => {
    if (copy.spec.out) {
      // On its own clock and curve, not the transition's ease.
      const out = pinOutFrame((now - copy.start) / copy.duration);
      return { anchor: copy.from, alpha: copy.alphaFrom * out.alpha, scale: out.scale };
    }
    const share = progressOf(copy, now);
    return {
      anchor: anchorAt(copy.from, copy.to, share),
      alpha: lerp(copy.alphaFrom, copy.alphaTo, weightOf(copy, share)),
    };
  };

  const live = () => copies.filter((copy) => !copy.done).map((copy) => copy.hide);
  const applyFeatureHides = () => hidden.features(live());
  const applyHubHides = () => hidden.hubs(live());

  const notifyTransit = () => {
    const next = new Set<string>();
    for (const copy of copies) if (!copy.done && copy.spec.spotId) next.add(copy.spec.spotId);
    const same = next.size === transit.size && [...next].every((id) => transit.has(id));
    transit = next;
    if (!same) for (const listener of listeners) listener();
  };

  const draw = (now: number) => {
    if (!copies.length) {
      overlay.clear();
      return;
    }
    const frames: CopyFrame[] = copies.map((copy) => {
      const { anchor, alpha, scale } = stateOf(copy, now);
      return { image: copy.spec.image, ...anchor, alpha: alpha * copy.spec.opacity, scale };
    });
    overlay.draw(frames, pinScale());
  };

  const tick = (now: number) => {
    frame = 0;
    if (!waitingForData) {
      let finished = false;
      for (const copy of copies) {
        if (copy.done || now < copy.start + copy.duration) continue;
        copy.done = true;
        finished = true;
      }
      if (finished) {
        // The map shows the real markers in its next frame; the copies go in
        // that same frame, from the render event.
        applyFeatureHides();
        releasePending = true;
        map.triggerRepaint();
      }
    }
    // A moving map draws every frame, and the copies are drawn after it, from
    // its render event, with the camera of that frame.
    if (renderedAt < now && !map.isMoving()) draw(performance.now());
    if (copies.length) frame = requestAnimationFrame(tick);
  };

  const loop = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };

  const onRender = () => {
    if (!copies.length) return;
    if (releasePending) {
      releasePending = false;
      copies = copies.filter((copy) => !copy.done);
      applyHubHides();
      notifyTransit();
    }
    renderedAt = performance.now();
    draw(renderedAt);
  };

  const land = () => {
    clearTimeout(dataTimer);
    cancelAnimationFrame(landFrame);
    waitingForData = false;
  };

  const onSourceData = (event: MapSourceDataEvent) => {
    if (!waitingForData || event.sourceId !== SPOT_SOURCE_ID || !event.isSourceLoaded) return;
    cancelAnimationFrame(landFrame);
    // Hub markers swap a frame after this event (usePlaceHubs); land after them.
    landFrame = requestAnimationFrame(() => {
      landFrame = requestAnimationFrame(land);
    });
  };

  const cancel = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    land();
    for (const copy of copies) copy.done = true;
    applyFeatureHides();
    copies = [];
    releasePending = false;
    applyHubHides();
    notifyTransit();
    overlay.clear();
  };

  const start = ({ mode, copies: specs, targets, waitForData }: TransitionStart) => {
    if (prefersReducedMotion()) {
      cancel();
      return;
    }
    const now = performance.now();
    const { base, fast } = motionTokens();
    const duration = mode === "fade" ? fast : base;
    // A transition still running hands over its markers where they are now.
    const flying = new Map<string, Copy>();
    for (const copy of copies) if (!copy.done && copy.spec.side === "after") flying.set(copy.spec.identity, copy);
    const current = new Map([...flying].map(([id, copy]) => [id, stateOf(copy, now)]));
    const taken = new Set<Copy>();
    const started = specs.map((spec): Copy => {
      const own = flying.get(spec.identity);
      const ownState = own ? current.get(spec.identity) : undefined;
      const source = spec.relative && (spec.kind === "split" || spec.kind === "move") ? current.get(spec.relative) : undefined;
      if (own) taken.add(own);
      const startAlpha = spec.kind === "split" || spec.kind === "appear" ? 0 : 1;
      return {
        spec,
        from: ownState?.anchor ?? source?.anchor ?? spec.from,
        to: spec.to,
        alphaFrom: ownState?.alpha ?? startAlpha,
        alphaTo: END_ALPHA[spec.kind],
        start: now,
        duration: spec.out ? pinOutMotion.ms : duration,
        hide: spec.hide,
        done: false,
      };
    });
    const carried = copies.filter((copy) => !copy.done && !taken.has(copy));
    for (const copy of carried) {
      if (copy.spec.side === "after") copy.hide = targets.get(copy.spec.identity) ?? copy.hide;
    }
    copies = [...copies.filter((copy) => copy.done), ...carried, ...started];
    overlay.prepare(new Set(started.map((copy) => copy.spec.image)), pinScale());
    if (waitForData) {
      waitingForData = true;
      clearTimeout(dataTimer);
      dataTimer = setTimeout(land, DATA_FALLBACK_MS);
    }
    applyFeatureHides();
    applyHubHides();
    notifyTransit();
    draw(now);
    loop();
  };

  map.on("render", onRender);
  map.on("sourcedata", onSourceData);
  // A new style drops every feature state, hidden markers included.
  map.on("style.load", cancel);

  const store: GroupTransit = {
    has: (spotId) => transit.has(spotId),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };

  return {
    start,
    busy: () => copies.length > 0,
    transit: store,
    destroy: () => {
      cancel();
      map.off("render", onRender);
      map.off("sourcedata", onSourceData);
      map.off("style.load", cancel);
      overlay.remove();
      hidden.remove();
      listeners.clear();
    },
  };
}

export type GroupTransitions = ReturnType<typeof createGroupTransitions>;
