import type { SpotWithMetrics } from "../../../app/types";
import { mapNoteText } from "../mapPresentation";
import { HUB_PIN, SPOT_PIN } from "../spotPin";
import { SPOT_PIN_SCALE } from "../spotPinFeatures";
import type { LayoutGroup } from "../spotLayout";
import { screenPointOf, spotNoteWidth, type MapCamera, type MapSize } from "../spotNotePlacement";
import { hubLabelShiftFor, hubLabelWidthOf } from "./hubLabelPlacement";
import { touchesAny, type ScreenBox } from "./mapControls";

// The views over the map (place names, notes) take no touch, so a pan that
// starts on one still moves the map and never ends as a tap on it. A tap is
// matched to them here, from where they stand once the map rests.
const NOTE_LIFT = -(SPOT_PIN.MIDDLE + SPOT_PIN.DISK + 7) * SPOT_PIN_SCALE;
export const HUB_LABEL_LIFT = -(HUB_PIN.GAP + HUB_PIN.SIZE + 6) * SPOT_PIN_SCALE;
// The pill and its tail.
const BOX_HEIGHT = 30;
// A finger is wider than the pill's edge.
const SLOP = 6;

export type OverlayBox<T> = {
  item: T;
  coordinate: [number, number];
  // Sideways shift of the view from its point, and its own offset.
  offset: [number, number];
  width: number;
  lift: number;
};

export const noteBox = <T>(item: T, coordinate: [number, number], offset: [number, number], shiftX: number, title: string): OverlayBox<T> => ({
  item,
  coordinate,
  offset: [offset[0] + shiftX, offset[1]],
  width: spotNoteWidth(title),
  lift: NOTE_LIFT,
});

export const hubLabelBox = <T>(item: T, coordinate: [number, number], shiftX: number, width: number): OverlayBox<T> => ({
  item,
  coordinate,
  offset: [shiftX, 0],
  width,
  lift: HUB_LABEL_LIFT,
});

// A place name that would touch a control floating over the map fades out,
// and so does one whose square is off the map, until the map moves it clear
// (webapp hubLabelInset.ts). Measured where the map rests.
export function hubLabelFaded(
  group: { id: string; latitude: number; longitude: number; place: { name: string; mergedCities?: number } | null },
  camera: MapCamera,
  size: MapSize,
  controls: readonly ScreenBox[],
) {
  if (!group.place) return false;
  const { x, y } = screenPointOf([group.longitude, group.latitude], camera, size);
  if (x < 0 || x > size.width) return true;
  const half = hubLabelWidthOf(group.place) / 2;
  const centerX = x + hubLabelShiftFor(group, camera, size);
  const bottom = y + HUB_LABEL_LIFT;
  return touchesAny({ left: centerX - half, right: centerX + half, top: bottom - BOX_HEIGHT, bottom }, controls);
}

// The box under the tap, the topmost (last drawn) first.
export function overlayAt<T>(boxes: readonly OverlayBox<T>[], point: [number, number], camera: MapCamera, size: MapSize): T | null {
  const [px, py] = point;
  for (let index = boxes.length - 1; index >= 0; index -= 1) {
    const box = boxes[index];
    const { x, y } = screenPointOf(box.coordinate, camera, size);
    const centerX = x + box.offset[0];
    const bottom = y + box.offset[1] + box.lift;
    if (Math.abs(px - centerX) <= box.width / 2 + SLOP && py <= bottom + SLOP && py >= bottom - BOX_HEIGHT - SLOP) return box.item;
  }
  return null;
}

type MapGroup = LayoutGroup<SpotWithMetrics>;
export type OverlayHit = { group?: MapGroup; note?: SpotWithMetrics; openPin?: SpotWithMetrics };
const NO_OFFSET: [number, number] = [0, 0];

export const hubLabelMarkerId = (groupId: string) => `place-hub-${groupId}`;
// The grown pin of the post in view: its disk, and the tail under it.
export const OPEN_PIN_SCALE = 1.3;
const OPEN_PIN_MIDDLE = SPOT_PIN.MIDDLE * SPOT_PIN_SCALE * OPEN_PIN_SCALE;
const OPEN_PIN_DISK = SPOT_PIN.DISK * SPOT_PIN_SCALE * OPEN_PIN_SCALE;
const PIN_SLOP = 4;

export function onOpenPin(coordinate: [number, number], offset: [number, number], [px, py]: [number, number], camera: MapCamera, size: MapSize) {
  const tip = screenPointOf(coordinate, camera, size);
  const dx = px - tip.x - offset[0];
  const up = tip.y + offset[1] - py;
  if (Math.hypot(dx, up - OPEN_PIN_MIDDLE) <= OPEN_PIN_DISK + PIN_SLOP) return true;
  return Math.abs(dx) <= SLOP && up >= 0 && up <= OPEN_PIN_MIDDLE;
}

export type TapInput = {
  point: [number, number] | undefined;
  // The view the map says the tap landed on, when it landed on one.
  markerId: string | undefined;
  groups: readonly MapGroup[];
  notes: readonly { spot: SpotWithMetrics; shiftX: number }[];
  offsets: ReadonlyMap<string, [number, number]>;
  openPin: SpotWithMetrics | null;
  camera: MapCamera | null;
  size: MapSize | null;
};

// The grown pin, place name or note under a tap on the map, if any.
export function tappedOverlay({ point, markerId, groups, notes, offsets, openPin, camera, size }: TapInput): OverlayHit | null {
  if (point && camera && size) {
    const offsetOf = (spot: SpotWithMetrics) => offsets.get(spot.id) ?? NO_OFFSET;
    if (openPin && onOpenPin([openPin.longitude, openPin.latitude], offsetOf(openPin), point, camera, size)) return { openPin };
    const boxes = [
      ...groups.flatMap((group) =>
        group.place
          ? [hubLabelBox<OverlayHit>({ group }, [group.longitude, group.latitude], hubLabelShiftFor(group, camera, size), hubLabelWidthOf(group.place))]
          : [],
      ),
      ...notes.map(({ spot, shiftX }) =>
        noteBox<OverlayHit>({ note: spot }, [spot.longitude, spot.latitude], offsetOf(spot), shiftX, mapNoteText(spot.caption) ?? ""),
      ),
    ];
    const hit = overlayAt(boxes, point, camera, size);
    if (hit) return hit;
  }
  // The map's own answer, for a tap while the last rest is out of date.
  const group = markerId ? groups.find((each) => hubLabelMarkerId(each.id) === markerId) : undefined;
  return group ? { group } : null;
}
