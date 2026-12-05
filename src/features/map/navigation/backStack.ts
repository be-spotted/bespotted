import { panelsToClose, type PanelFlags, type PanelKey } from "./panelExclusivity";

// What the right panel shows: the open post and the sheet above it, each by
// identity ("notifications", "profile:<id>"). A profile is the only sheet
// whose identity changes while it stays open. On a phone a topic list (a
// #tag) replaces the feed under them, so it is a layer too; wide screens keep
// it out (null).
export type Layers = { spot: string | null; sheet: string | null; topic: string | null };

export const NO_LAYERS: Layers = { spot: null, sheet: null, topic: null };

const SHEETS: PanelKey[] = ["profile", "settings", "notifications", "messages", "saved"];

type LayerSource = {
  selected: { id: string } | null;
  viewingProfile: { id: string } | null;
  phoneTopic: string | null;
};

// A panel that a newly opened one is about to close (usePanelExclusivity runs
// after this render) already counts as closed, so a replacement is one step.
export function layersOf(c: LayerSource, flags: PanelFlags, previous: PanelFlags): Layers {
  const stale = panelsToClose(previous, flags);
  const shown = (key: PanelKey) => !!flags[key] && !stale.includes(key);
  const sheet = SHEETS.find(shown) ?? null;
  return {
    spot: shown("spot") ? (c.selected?.id ?? null) : null,
    sheet: sheet === "profile" ? `profile:${c.viewingProfile?.id ?? ""}` : sheet,
    topic: c.phoneTopic,
  };
}

export type BackStep = "push" | "pop" | "clear" | "none";

export type BackTransition = {
  previous: Layers;
  next: Layers;
  top: Layers | null;
  // The change came from a back action: browser Back, Escape, a header close.
  back: boolean;
  // A fresh start: the rail, the logo, the composer.
  reset: boolean;
  // A search result opened it, so back returns to the search.
  search?: boolean;
};

const MAX_DEPTH = 30;

export const sameLayers = (a: Layers, b: Layers) => a.spot === b.spot && a.sheet === b.sheet && a.topic === b.topic;

const isEmpty = (layers: Layers) => layers.spot === null && layers.sheet === null && layers.topic === null;

const KEYS = ["spot", "sheet", "topic"] as const;

// Every layer still shown in `next` is part of `scene`, so restoring the scene
// only adds what was closed.
export const partOf = (next: Layers, scene: Layers) =>
  KEYS.every((key) => next[key] === null || next[key] === scene[key]);

export function backStep({ previous, next, top, back, reset, search }: BackTransition): BackStep {
  if (reset) return "clear";
  if (sameLayers(previous, next)) return "none";
  const opened = KEYS.some((key) => next[key] !== null && next[key] !== previous[key]);
  if (opened) {
    const replaced = KEYS.some((key) => previous[key] !== null && previous[key] !== next[key]);
    // One post swapped for another from the feed or the map replaces it in place.
    const postSwap =
      previous.sheet === null &&
      next.sheet === null &&
      previous.spot !== null &&
      next.spot !== null &&
      previous.topic === next.topic;
    return (replaced && !postSwap) || search ? "push" : "none";
  }
  if (back) return top && partOf(next, top) ? "pop" : "none";
  // Closed some other way (show on map, a removed post): the way back is gone.
  return isEmpty(next) ? "clear" : "none";
}

export type BackScene = { layers: Layers };

export type BackResult<S extends BackScene> = { stack: S[]; restore: S | null };

// `previousScene` is what was shown before this transition, the view a push
// remembers. A pop hands back the scene to show again.
export function nextBackStack<S extends BackScene>(
  stack: S[],
  transition: Omit<BackTransition, "top">,
  previousScene: S,
): BackResult<S> {
  const top = stack[stack.length - 1] ?? null;
  const step = backStep({ ...transition, top: top?.layers ?? null });
  if (step === "clear") return { stack: stack.length ? [] : stack, restore: null };
  if (step === "push") return { stack: [...stack, previousScene].slice(-MAX_DEPTH), restore: null };
  if (step === "pop" && top) return { stack: stack.slice(0, -1), restore: top };
  return { stack, restore: null };
}
