import type { SpotLayout } from "./spotLayout";

// One marker of a layout, as a transition sees it. A pin is one post, a square
// or a hub is a group; `key` is the layout's own id (the post id for a pin).
export type MarkerShape = "pin" | "square" | "hub";

export type MarkerAnchor = {
  latitude: number;
  longitude: number;
  // Screen offset at pin scale 1, such as the fan of pins sharing a spot.
  offset: readonly [number, number];
};

export type TransitionMarker = MarkerAnchor & {
  key: string;
  shape: MarkerShape;
  members: readonly string[];
};

// split: a child leaves its parent's anchor for its own and fades in.
// merge: a child moves to its parent's anchor and fades out into it.
// move: the same posts under another marker, which slides across.
// appear / disappear: fades in place, for a parent and for a marker with no
// related group.
export type MotionKind = "split" | "merge" | "move" | "appear" | "disappear";

export type MarkerMotion = {
  kind: MotionKind;
  // Which layout's marker the copy draws.
  side: "before" | "after";
  marker: TransitionMarker;
  // The marker on the other side this one comes from or goes to.
  relative: TransitionMarker | null;
  from: MarkerAnchor;
  to: MarkerAnchor;
};

// none: nothing to animate. fade: too many markers move, so everything that
// changes cross-fades in place instead.
export type TransitionMode = "none" | "move" | "fade";

export type TransitionPlan = { mode: TransitionMode; motions: MarkerMotion[] };

export const MAX_MOVING_MARKERS = 30;

const NO_OFFSET: readonly [number, number] = [0, 0];

type LayoutSpot = { id: string; latitude: number; longitude: number };

export function transitionMarkersOf<T extends LayoutSpot>(
  layout: SpotLayout<T>,
  offsetOf: (spotId: string) => readonly [number, number] = () => NO_OFFSET,
): TransitionMarker[] {
  const pins = layout.pins.map((spot) => ({
    key: spot.id,
    shape: "pin" as const,
    latitude: spot.latitude,
    longitude: spot.longitude,
    offset: offsetOf(spot.id),
    members: [spot.id],
  }));
  const groups = layout.groups.map((group) => ({
    key: group.id,
    shape: group.place ? ("hub" as const) : ("square" as const),
    latitude: group.latitude,
    longitude: group.longitude,
    offset: NO_OFFSET,
    members: group.spots.map((spot) => spot.id),
  }));
  return [...pins, ...groups];
}

// A square keeps its look across levels when it keeps its anchor post, though
// each level names it after itself (area:, district:, free:).
export const markerIdentity = (marker: TransitionMarker) =>
  marker.shape === "pin" ? `pin:${marker.key}` : `${marker.shape}:${marker.key.replace(/^(area|district|free):/, "seed:")}`;

const anchorOf = ({ latitude, longitude, offset }: MarkerAnchor): MarkerAnchor => ({ latitude, longitude, offset });

const sameAnchor = (a: MarkerAnchor, b: MarkerAnchor) =>
  a.latitude === b.latitude &&
  a.longitude === b.longitude &&
  a.offset[0] === b.offset[0] &&
  a.offset[1] === b.offset[1];

const byIdentity = (a: TransitionMarker, b: TransitionMarker) => {
  const left = markerIdentity(a);
  const right = markerIdentity(b);
  return left < right ? -1 : left > right ? 1 : 0;
};

// The marker on the other side sharing the most posts with this one; a tie
// goes to the smaller marker, which gives more of itself, then to the identity that sorts first.
const closestRelative = (
  marker: TransitionMarker,
  holderOf: Map<string, TransitionMarker>,
): TransitionMarker | null => {
  const shared = new Map<TransitionMarker, number>();
  for (const id of marker.members) {
    const holder = holderOf.get(id);
    if (holder) shared.set(holder, (shared.get(holder) ?? 0) + 1);
  }
  let best: TransitionMarker | null = null;
  let bestCount = 0;
  for (const [holder, count] of shared) {
    const better =
      !best ||
      count > bestCount ||
      (count === bestCount && holder.members.length < best.members.length) ||
      (count === bestCount && holder.members.length === best.members.length && byIdentity(holder, best) < 0);
    if (better) {
      best = holder;
      bestCount = count;
    }
  }
  return best;
};

const holdersOf = (markers: TransitionMarker[]) => {
  const holders = new Map<string, TransitionMarker>();
  for (const marker of markers) for (const id of marker.members) holders.set(id, marker);
  return holders;
};

const moves = (motion: MarkerMotion) => !sameAnchor(motion.from, motion.to);

// Everything that changes fades where it stands: the old markers out, the new in.
const crossFade = (motions: MarkerMotion[]): MarkerMotion[] =>
  motions.flatMap((motion) => {
    const own = anchorOf(motion.marker);
    const fadeOf = (side: "before" | "after", marker: TransitionMarker): MarkerMotion => ({
      kind: side === "before" ? "disappear" : "appear",
      side,
      marker,
      relative: null,
      from: anchorOf(marker),
      to: anchorOf(marker),
    });
    if (motion.kind === "move" && motion.relative) return [fadeOf("before", motion.relative), fadeOf("after", motion.marker)];
    return [{ ...fadeOf(motion.side, motion.marker), from: own, to: own }];
  });

// How every marker gets from one layout to the next, related through the posts
// they hold, never through where they sit. A marker that keeps its identity and
// its place does not move, even when its count changes. A motion that neither
// starts nor ends where `visible` says is left out: it swaps at once, unseen.
// `calm` cross-fades every change in place, for changes the user did not make.
export function planGroupTransition(
  before: TransitionMarker[],
  after: TransitionMarker[],
  visible: (anchor: MarkerAnchor) => boolean = () => true,
  calm = false,
): TransitionPlan {
  const beforeById = new Map(before.map((marker) => [markerIdentity(marker), marker]));
  const afterById = new Map(after.map((marker) => [markerIdentity(marker), marker]));
  const kept = new Set([...afterById.keys()].filter((id) => beforeById.has(id)));
  const beforeHolders = holdersOf(before);
  const afterHolders = holdersOf(after);
  const motions: MarkerMotion[] = [];
  const consumed = new Set<TransitionMarker>();

  for (const marker of [...after].sort(byIdentity)) {
    const id = markerIdentity(marker);
    if (kept.has(id)) {
      const old = beforeById.get(id) as TransitionMarker;
      if (!sameAnchor(old, marker)) {
        motions.push({ kind: "move", side: "after", marker, relative: old, from: anchorOf(old), to: anchorOf(marker) });
      }
      continue;
    }
    const source = closestRelative(marker, beforeHolders);
    const own = anchorOf(marker);
    if (!source) {
      motions.push({ kind: "appear", side: "after", marker, relative: null, from: own, to: own });
    } else if (marker.members.length < source.members.length || kept.has(markerIdentity(source))) {
      motions.push({ kind: "split", side: "after", marker, relative: source, from: anchorOf(source), to: own });
    } else if (marker.members.length > source.members.length || consumed.has(source)) {
      motions.push({ kind: "appear", side: "after", marker, relative: source, from: own, to: own });
    } else {
      consumed.add(source);
      motions.push({ kind: "move", side: "after", marker, relative: source, from: anchorOf(source), to: own });
    }
  }

  for (const marker of [...before].sort(byIdentity)) {
    if (kept.has(markerIdentity(marker)) || consumed.has(marker)) continue;
    const target = closestRelative(marker, afterHolders);
    const own = anchorOf(marker);
    if (target && (target.members.length > marker.members.length || kept.has(markerIdentity(target)))) {
      motions.push({ kind: "merge", side: "before", marker, relative: target, from: own, to: anchorOf(target) });
    } else {
      motions.push({ kind: "disappear", side: "before", marker, relative: target, from: own, to: own });
    }
  }

  const seen = motions.filter((motion) => visible(motion.from) || visible(motion.to));
  if (!seen.length) return { mode: "none", motions: seen };
  if (calm || seen.filter(moves).length > MAX_MOVING_MARKERS) return { mode: "fade", motions: crossFade(seen) };
  return { mode: "move", motions: seen };
}
