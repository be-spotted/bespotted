import type { ReactElement } from "react";

import type { MapCtx } from "./controller/useTrustPanelsWeb";

const RAW = Symbol("raw screen state");

export type Tracker<P> = {
  // What reads go through: the screen state, or the tracked state of the view
  // around this one, so that view also learns what this one needs.
  source: MapCtx;
  // The plain screen state, for the keys of a spread.
  raw: MapCtx;
  // Each key read, with the value it had when it was read: a view that drew
  // a later value (a child rendering on its own state) is compared with that.
  read: Map<PropertyKey, unknown>;
  readAll: boolean;
  props: P | null;
  element: ReactElement | null;
};

export const rawOf = (ctx: MapCtx): MapCtx => (Reflect.get(ctx, RAW) as MapCtx | undefined) ?? ctx;

export function createTracker<P>(ctx: MapCtx): Tracker<P> {
  return { source: ctx, raw: rawOf(ctx), read: new Map(), readAll: false, props: null, element: null };
}

// The screen state as one view sees it: every read is noted, and always
// answered from the newest state, so a handler that runs later never sees an
// old value. Reads go through the view around this one, which so learns them.
export function trackedCtx<P>(tracker: Tracker<P>): MapCtx {
  const note = (key: PropertyKey) => {
    const value: unknown = Reflect.get(tracker.source, key);
    tracker.read.set(key, value);
    return value;
  };
  return new Proxy({} as MapCtx, {
    get: (_target, key) => (key === RAW ? tracker.raw : note(key)),
    has: (_target, key) => {
      note(key);
      return Reflect.has(tracker.source, key);
    },
    ownKeys: () => {
      tracker.readAll = true;
      return Reflect.ownKeys(tracker.source);
    },
    getOwnPropertyDescriptor: (_target, key) => {
      const value = note(key);
      const descriptor = Reflect.getOwnPropertyDescriptor(tracker.raw, key);
      return descriptor ? { ...descriptor, value, configurable: true } : undefined;
    },
  });
}

// True when nothing the view read and none of its other props changed since
// it drew them. The current values are read through the view around this one,
// so a view that skips still tells it what it depends on.
export function unchanged<P extends { ctx: MapCtx }>(tracker: Tracker<P>, props: P) {
  const before = tracker.props;
  if (!tracker.element || !before) return false;
  if (tracker.readAll) {
    Reflect.ownKeys(props.ctx);
    return false;
  }
  for (const key of Object.keys(props) as (keyof P)[]) {
    if (key !== "ctx" && !Object.is(props[key], before[key])) return false;
  }
  let same = true;
  for (const [key, value] of tracker.read) {
    if (!Object.is(value, Reflect.get(props.ctx, key))) same = false;
  }
  return same;
}

// Called when the view renders again: what it reads from now on is noted afresh.
export function beginRender<P extends { ctx: MapCtx }>(tracker: Tracker<P>, props: P): MapCtx {
  tracker.props = props;
  tracker.read = new Map();
  tracker.readAll = false;
  return trackedCtx(tracker);
}
