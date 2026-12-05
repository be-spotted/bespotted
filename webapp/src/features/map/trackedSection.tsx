import { useRef, type ComponentType } from "react";

import { beginRender, createTracker, rawOf, unchanged, type Tracker } from "./trackedCtx";
import type { MapCtx } from "./controller/useTrustPanelsWeb";

// The map screen keeps all its state in one object, so every change used to
// render every section again. A tracked view renders again only when a value
// it read changed, or one of its other props; otherwise React gets the same
// element and skips it.
export function trackedSection<P extends { ctx: MapCtx }>(View: ComponentType<P>) {
  function Tracked(props: P) {
    const ref = useRef<Tracker<P> | null>(null);
    ref.current ??= createTracker<P>(props.ctx);
    const tracker = ref.current;
    tracker.source = props.ctx;
    tracker.raw = rawOf(props.ctx);
    if (tracker.element && unchanged(tracker, props)) return tracker.element;
    tracker.element = <View {...props} ctx={beginRender(tracker, props)} />;
    return tracker.element;
  }
  Tracked.displayName = `Tracked(${View.displayName ?? View.name})`;
  return Tracked;
}
