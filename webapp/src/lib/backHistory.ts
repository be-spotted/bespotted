import { popped, settle, startStack, type Marker, type Step } from "./historyStack";

// The one owner of the browser history (rules in historyStack.ts). The map
// reports how many of its layers are open and how to close the top one; the
// photo viewer and dialogs register themselves as layers above it.

const KEY = "bespottedBack";
const ROOT_PATH = "/";
const SETTLE_MS = 40;
const GO_TIMEOUT_MS = 2000;

type MapLayers = {
  depth: number;
  close: () => void;
  // The address of the open post when it came from a link (/spots/<id>).
  link: () => string | null;
};

type Layer = { close: () => void };

const markerOf = (state: unknown): Marker | null => {
  const marker = (state as Record<string, unknown> | null)?.[KEY] as Marker | undefined;
  return marker && typeof marker.s === "string" && typeof marker.i === "number" ? marker : null;
};

const withMarker = (state: unknown, marker: Marker) => ({
  ...(state && typeof state === "object" ? state : {}),
  [KEY]: marker,
});

let map: MapLayers | null = null;
const layers: Layer[] = [];
let activations = 0;
let openAtActivation = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let stack = startStack(Math.random().toString(36).slice(2), markerOf(window.history.state));
if (!markerOf(window.history.state)) {
  window.history.replaceState(withMarker(window.history.state, { s: stack.session, i: 0 }), "");
}

const open = () => (map?.depth ?? 0) + layers.length;

const isActive = () => (navigator as { userActivation?: { isActive: boolean } }).userActivation?.isActive ?? true;

function closeTop() {
  const top = layers[layers.length - 1];
  if (top) top.close();
  else map?.close();
}

function push(index: number) {
  const link = map?.link() ?? null;
  // The page under a post opened from a link is the plain map, so a reload
  // after the post was closed does not open it again.
  if (link && window.location.href === link) window.history.replaceState(window.history.state, "", ROOT_PATH);
  window.history.pushState(withMarker(null, { s: stack.session, i: index }), "", link ?? undefined);
}

function run({ state, command }: Step) {
  stack = state;
  if (!command) return;
  if (command.kind === "close") closeTop();
  else if (command.kind === "go") {
    const target = stack.expect;
    window.history.go(command.delta);
    // An entry the browser dropped (it keeps a limited number) never answers.
    setTimeout(() => {
      if (stack.expect === target) stack = { ...stack, expect: null };
    }, GO_TIMEOUT_MS);
  } else push(command.index);
  if (command.kind !== "go") schedule();
}

function settleNow() {
  timer = null;
  run(settle(stack, open(), { count: activations, active: isActive(), openBefore: openAtActivation }));
}

function schedule() {
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(settleNow, SETTLE_MS);
}

const onPop = (event: PopStateEvent) => {
  // A push notification sends its own untrusted popstate to open a post.
  if (!event.isTrusted) return;
  run(popped(stack, markerOf(event.state), open(), activations));
  schedule();
};

// The events that give the page a user activation (HTML "activation
// triggering input event"): a key other than Escape, a mouse press, a lifted
// finger or pen. A touch that scrolls ends in pointercancel instead.
const onActivation = (event: Event) => {
  if (event instanceof KeyboardEvent && event.key === "Escape") return;
  if (event instanceof PointerEvent && (event.type === "pointerdown") !== (event.pointerType === "mouse")) return;
  activations += 1;
  openAtActivation = open();
  if (open() > (stack.depths[stack.index] ?? Infinity) || timer !== null) schedule();
};

const ACTIVATION_EVENTS = ["keydown", "pointerdown", "pointerup"];

window.addEventListener("popstate", onPop);
for (const type of ACTIVATION_EVENTS) window.addEventListener(type, onActivation, true);
import.meta.hot?.dispose(() => {
  window.removeEventListener("popstate", onPop);
  for (const type of ACTIVATION_EVENTS) window.removeEventListener(type, onActivation, true);
});

// The first binding also lets a reload step back off the entries of the
// earlier load, once the map has read the address it opened with.
export function bindMapLayers(next: MapLayers | null) {
  const changed = !map || !next || map.depth !== next.depth;
  map = next;
  if (changed) schedule();
}

// A layer above the map (the photo viewer, a dialog). Back runs `close`; the
// owner calls the returned release once the layer is gone, however it closed.
export function openHistoryLayer(close: () => void): () => void {
  const layer = { close };
  layers.push(layer);
  schedule();
  return () => {
    const index = layers.indexOf(layer);
    if (index < 0) return;
    layers.splice(index, 1);
    schedule();
  };
}
