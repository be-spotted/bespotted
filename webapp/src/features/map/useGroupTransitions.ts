import { useEffect, useRef } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import {
  markerIdentity,
  planGroupTransition,
  transitionMarkersOf,
  type MarkerAnchor,
  type MarkerMotion,
  type TransitionMarker,
} from "@shared/features/map/groupTransitionPlan";
import { levelForZoom, type MapLevel } from "@shared/features/map/mapLevels";

import {
  createGroupTransitions,
  type CopySpec,
  type GroupTransit,
  type GroupTransitions,
  type HideTarget,
} from "./groupTransitions";
import { spotFeatureId, type LevelLayout, type SpotFeatures } from "./levelFeatures";
import { PLACING_OPACITY, SPOT_SOURCE_ID } from "./mapLayers";
import { pinExpiry } from "@shared/features/map/pinExpiry";
import { pinLanding } from "@shared/features/map/pinLanding";
import { hubImageId, pinLookOf, spotPinImageId } from "./spotPinImages";

type GroupTransitionOptions = {
  levels: LevelLayout[];
  data: SpotFeatures;
  pinScale: number;
  placing: boolean;
  // The data changed without the user: it cross-fades in place.
  calm: boolean;
};

// What the map shows: a level of one set of layouts, drawn from one data set.
type Shown = { level: MapLevel; levels: LevelLayout[]; data: SpotFeatures };

type Side = { layout: LevelLayout; data: SpotFeatures };

const NO_OFFSET: readonly [number, number] = [0, 0];
// How far past the view's edges a motion still counts as seen, as a share of
// the view: a zoom out brings that much into sight within a transition.
const SIGHT_MARGIN = 0.5;

const markersOf = ({ layout, spread }: LevelLayout) =>
  transitionMarkersOf(layout, (spotId) => spread.get(spotId) ?? NO_OFFSET);

const pinImages = new WeakMap<SpotFeatures, Map<number, string>>();

const pinImageOf = (data: SpotFeatures, featureId: number) => {
  let images = pinImages.get(data);
  if (!images) {
    images = new Map();
    for (const feature of data.features) {
      if (typeof feature.id === "number") images.set(feature.id, String(feature.properties?.pinImage));
    }
    pinImages.set(data, images);
  }
  return images.get(featureId) ?? null;
};

// From the canvas attributes, which need no layout pass.
const inSight = (map: MaplibreMap) => {
  const canvas = map.getCanvas();
  const ratio = map.getPixelRatio();
  const width = canvas.width / ratio;
  const height = canvas.height / ratio;
  return ({ latitude, longitude }: MarkerAnchor) => {
    const point = map.project([longitude, latitude]);
    return (
      point.x >= -width * SIGHT_MARGIN &&
      point.x <= width * (1 + SIGHT_MARGIN) &&
      point.y >= -height * SIGHT_MARGIN &&
      point.y <= height * (1 + SIGHT_MARGIN)
    );
  };
};

const hideOf = (side: Side, marker: TransitionMarker): HideTarget =>
  marker.shape === "hub" ? { hubId: marker.key } : { featureId: spotFeatureId(side.layout.layout.level, marker.key) };

// Starts the copies when the level or the data changes; see groupTransitions.
export function useGroupTransitions(map: MaplibreMap | null, options: GroupTransitionOptions) {
  const latest = useRef(options);
  latest.current = options;
  const runnerRef = useRef<GroupTransitions | null>(null);
  const shown = useRef<Shown>({ level: "areas", levels: options.levels, data: options.data });
  const listeners = useRef(new Set<() => void>());
  const transit = useRef<GroupTransit>({
    has: (spotId) => runnerRef.current?.transit.has(spotId) ?? false,
    subscribe: (listener) => {
      listeners.current.add(listener);
      return () => listeners.current.delete(listener);
    },
  });

  useEffect(() => {
    if (!map) return;
    // useMapLevel starts at this level without reporting it.
    shown.current = { ...shown.current, level: levelForZoom(map.getZoom(), null) };
    const runner = createGroupTransitions(map, () => latest.current.pinScale);
    const unsubscribe = runner.transit.subscribe(() => {
      for (const listener of listeners.current) listener();
    });
    runnerRef.current = runner;
    return () => {
      unsubscribe();
      runner.destroy();
      runnerRef.current = null;
    };
  }, [map]);

  const specOf = (before: Side, after: Side, motion: MarkerMotion): CopySpec => {
    const side = motion.side === "before" ? before : after;
    const { marker } = motion;
    const hide = hideOf(side, marker);
    let image = hubImageId(marker.members.length);
    let opacity = latest.current.placing ? PLACING_OPACITY : 1;
    if ("featureId" in hide && map) {
      const shownShare = map.getFeatureState({ source: SPOT_SOURCE_ID, id: hide.featureId })?.shown;
      if (typeof shownShare === "number") opacity *= shownShare;
    }
    if (marker.shape === "pin" && "featureId" in hide) {
      const spot = side.layout.layout.pins.find((item) => item.id === marker.key);
      image = pinImageOf(side.data, hide.featureId) ?? (spot ? spotPinImageId(pinLookOf(spot, Date.now())) : image);
    }
    return {
      identity: markerIdentity(marker),
      relative: motion.relative ? markerIdentity(motion.relative) : null,
      side: motion.side,
      kind: motion.kind,
      image,
      from: motion.from,
      to: motion.to,
      hide,
      spotId: marker.shape === "pin" ? marker.key : null,
      opacity,
      // A pin whose post just ended sinks into its tip (pinExpiry.ts).
      out: motion.kind === "disappear" && marker.shape === "pin" && pinExpiry.goingOut(marker.key, Date.now()),
    };
  };

  const run = (before: Side | undefined, after: Side | undefined, waitForData: boolean, calm = false) => {
    const runner = runnerRef.current;
    if (!runner || !before || !after || !map?.getSource(SPOT_SOURCE_ID)) return;
    const beforeMarkers = markersOf(before.layout);
    // From an empty map (the first draw) nothing moves or changes: the
    // markers appear by themselves, without copies to hand back from.
    if (!beforeMarkers.length && !runner.busy()) return;
    const afterMarkers = markersOf(after.layout);
    const plan = planGroupTransition(beforeMarkers, afterMarkers, inSight(map), calm);
    if (plan.mode === "none" && !runner.busy()) return;
    const targets = new Map(afterMarkers.map((marker) => [markerIdentity(marker), hideOf(after, marker)]));
    // The pin of the post just published does not fade in: it lands (pinLanding).
    const motions = plan.motions.filter(
      ({ kind, marker }) => !(kind === "appear" && marker.shape === "pin" && pinLanding.waiting(marker.key)),
    );
    if (!motions.length && !runner.busy()) return;
    runner.start({
      mode: plan.mode === "fade" ? "fade" : "move",
      copies: motions.map((motion) => specOf(before, after, motion)),
      targets,
      waitForData,
    });
  };

  const sideOf = (state: Shown, level: MapLevel): Side | undefined => {
    const layout = state.levels.find((each) => each.layout.level === level);
    return layout && { layout, data: state.data };
  };

  // Called inside the map's zoom event, so the copies show in the frame the
  // level switches. Both sides use the data the map holds so far: new data
  // reaches it only in the effect below.
  const switchLevel = (next: MapLevel) => {
    const state = shown.current;
    if (next === state.level) return;
    const current: Shown = { ...state, level: next };
    run(sideOf(state, state.level), sideOf(current, next), false);
    shown.current = current;
  };

  const { data, levels } = options;
  useEffect(() => {
    const state = shown.current;
    if (state.levels === levels && state.data === data) return;
    const next: Shown = { level: state.level, levels, data };
    run(sideOf(state, state.level), sideOf(next, state.level), true, latest.current.calm);
    shown.current = next;
  }, [data, levels]);

  return { switchLevel, transit: transit.current };
}
