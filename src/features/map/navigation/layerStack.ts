import { nextBackStack, partOf, sameLayers, type BackResult, type BackScene, type BackTransition } from "./backStack";

// The app's layers over the map state, lowest first. Back closes the highest
// open one, so the order is the web's Escape chain (useEscapeChain) read from
// the bottom. The map state with the card row is the root: nothing open. A
// city opened from the country level sits under everything opened in it, and
// a place's panel over the list it raised.
export const LAYER_ORDER = [
  "country",
  "list",
  "topic",
  "group",
  "search",
  "placing",
  "composer",
  "replies",
  "post",
  "profile",
  "settings",
  "settingsPage",
  "messages",
  "chat",
  "notifications",
  "saved",
  "editor",
  "legal",
  "legalGate",
  "authPrompt",
  "feedback",
  "report",
] as const;

export type LayerKey = (typeof LAYER_ORDER)[number];

export type OpenLayers = Readonly<Partial<Record<LayerKey, boolean>>>;

export const openLayerKeys = (open: OpenLayers): LayerKey[] => LAYER_ORDER.filter((key) => open[key] === true);

export const topLayer = (open: OpenLayers): LayerKey | null => {
  const keys = openLayerKeys(open);
  return keys[keys.length - 1] ?? null;
};

// Back presses left before Back leaves the app: one per open layer, plus one
// per view the back stack remembers under them.
export const layerDepth = (open: OpenLayers, remembered: number) => openLayerKeys(open).length + remembered;

// The shared back stack (backStack.ts) with the app's one extra rule: a back
// action never pushes. A close that already put back the view below it
// (closing Saved reopens the profile it came from) is that view's pop.
export function layerBackStep<S extends BackScene>(
  stack: S[],
  transition: Omit<BackTransition, "top">,
  previousScene: S,
): BackResult<S> {
  if (!transition.back || transition.reset) return nextBackStack(stack, transition, previousScene);
  if (sameLayers(transition.previous, transition.next)) return { stack, restore: null };
  const top = stack[stack.length - 1];
  if (!top || !partOf(transition.next, top.layers)) return { stack, restore: null };
  return { stack: stack.slice(0, -1), restore: sameLayers(transition.next, top.layers) ? null : top };
}
