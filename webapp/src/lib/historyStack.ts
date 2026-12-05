// The browser history as a stack of layers (docs/UI_GUIDELINES.md, navigation
// on a phone). Pure, so every order of opening and closing can be tested.
//
// Chrome skips, on a real Back press, an entry from which the page pushed a
// new one without a user activation since its last history navigation (the
// history manipulation intervention). A push made while handling Back has no
// such activation, so the next Back would leave the site. The rules:
//
// - Entry `i` stands for `depths[i]` open layers; depths only grow upwards and
//   the base entry (0) is the map with nothing open.
// - Opening pushes one entry, only after a user activation that came after the
//   last history navigation. Without one the layer is owed an entry until the
//   next activation, and Back still closes it (below). The entry a tap pushes
//   stands for the layers that tap opened, so a layer still owed when it came
//   (a post opened from a link) stays owed and gets its own Back.
// - Back closes one layer (all layers of its entry when one tap opened
//   several). Then the position moves, by traversal only, to the highest entry
//   that is not above the layers still open: forward again when the entry left
//   still has a layer open, back when a close took more than one entry.
// - Any other close (header back, Escape, a save) also only traverses back.
// - Nothing is pushed or replaced while handling Back or Forward.
// - A reload keeps the tab's entries, each taken as one layer. Their layers
//   are gone (a closed layer never reopens), so the page traverses back to
//   the highest one still covered: the base, or a post link's own entry while
//   that post shows again.

export type Marker = { s: string; i: number };

export type StackState = {
  session: string;
  index: number;
  // Layers each entry stands for.
  depths: number[];
  // The index our own traversal heads to.
  expect: number | null;
  // A Back left this entry: the position may return up to it.
  backFrom: number | null;
  // After a Back: close layers until no more than this many are open.
  closeTarget: number | null;
  lastOpen: number;
  // The user activations counted at the last history navigation.
  activationsSeen: number;
};

export type Command = { kind: "push"; index: number } | { kind: "go"; delta: number } | { kind: "close" } | null;

export type Step = { state: StackState; command: Command };

// `openBefore`: the layers open when the latest activation came.
export type Activation = { count: number; active: boolean; openBefore: number };

// `current` is the marker of the entry the page loaded on, if it has one.
export function startStack(session: string, current: Marker | null): StackState {
  const index = current?.i ?? 0;
  return {
    session: current?.s ?? session,
    index,
    depths: Array.from({ length: index + 1 }, (_, entry) => entry),
    expect: null,
    backFrom: null,
    closeTarget: null,
    lastOpen: 0,
    activationsSeen: 0,
  };
}

const depthAt = (state: StackState, index: number) => state.depths[index] ?? Infinity;

// A popstate reached `marker` (null: an entry that is not ours).
export function popped(state: StackState, marker: Marker | null, open: number, activations: number): Step {
  const seen = { ...state, activationsSeen: activations };
  if (!marker || marker.s !== state.session) return { state: seen, command: null };
  if (state.expect === marker.i) return { state: { ...seen, index: marker.i, expect: null }, command: null };
  const next = { ...seen, index: marker.i, expect: null, closeTarget: null, backFrom: null };
  if (marker.i >= state.index) return { state: next, command: null };
  // Back. An entry's own layers close, or only the top one when the entry
  // left still has a layer open that never got an entry of its own.
  const from = state.index;
  const owed = open > depthAt(state, from);
  const closeTarget = owed ? open - 1 : depthAt(state, marker.i);
  if (open <= closeTarget) return { state: { ...next, backFrom: from }, command: null };
  return { state: { ...next, backFrom: from, closeTarget, lastOpen: open }, command: { kind: "close" } };
}

// Brings the history in line with `open` layers once the page has settled.
export function settle(state: StackState, open: number, activation: Activation): Step {
  if (state.expect !== null) return { state, command: null };
  let next = state;
  if (next.closeTarget !== null) {
    if (open > next.closeTarget && open < next.lastOpen) {
      return { state: { ...next, lastOpen: open }, command: { kind: "close" } };
    }
    next = { ...next, closeTarget: null };
  }
  let target = Math.max(next.index, next.backFrom ?? next.index);
  next = { ...next, backFrom: null };
  while (target > 0 && depthAt(next, target) > open) target -= 1;
  if (target !== next.index) {
    return { state: { ...next, expect: target }, command: { kind: "go", delta: target - next.index } };
  }
  const canPush = activation.active && activation.count > next.activationsSeen;
  if (open > depthAt(next, next.index) && canPush) {
    const index = next.index + 1;
    const owed = activation.openBefore > depthAt(next, next.index);
    const depth = owed ? Math.min(open, activation.openBefore) : open;
    const depths = [...next.depths.slice(0, index), depth];
    return { state: { ...next, index, depths, activationsSeen: activation.count }, command: { kind: "push", index } };
  }
  return { state: next, command: null };
}
