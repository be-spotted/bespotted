import { placeSpotPreviews, type SpotPreviewObstacle, type SpotPreviewViewport } from "./spotPreviewPlacement";
import { SPOT_PIN } from "./spotPin";

export type MapCamera = { center: [number, number]; zoom: number; bearing: number };
export type MapSize = { width: number; height: number };
type Located = { id: string; latitude: number; longitude: number };

export const SPOT_NOTE_MAX_WIDTH = 190;
const NOTE_HEIGHT = 30;
const NOTE_LIFT = SPOT_PIN.DISK + 7;
const NOTE_CHAR_WIDTH = 6.8;
const NOTE_PADDING = 24;
// Native views cost more than the web's elements while the map moves.
const NOTE_MAX_COUNT = 8;
const TILE_SIZE = 512;

const toWorld = ([longitude, latitude]: [number, number], zoom: number) => {
  const size = TILE_SIZE * 2 ** zoom;
  const sin = Math.sin((Math.max(-85.051129, Math.min(85.051129, latitude)) * Math.PI) / 180);
  return {
    x: ((longitude + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  };
};

// Where a coordinate sits on screen, from the camera the map last reported.
// The native call for this is async, one call per pin.
export const screenPointOf = (coordinate: [number, number], camera: MapCamera, size: MapSize) => {
  const point = toWorld(coordinate, camera.zoom);
  const center = toWorld(camera.center, camera.zoom);
  const angle = (-camera.bearing * Math.PI) / 180;
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  return {
    x: size.width / 2 + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: size.height / 2 + dx * Math.sin(angle) + dy * Math.cos(angle),
  };
};

// The coordinate under a screen point: screenPointOf turned around.
export const coordinateAtScreenPoint = (point: { x: number; y: number }, camera: MapCamera, size: MapSize): [number, number] => {
  const center = toWorld(camera.center, camera.zoom);
  const angle = (camera.bearing * Math.PI) / 180;
  const sx = point.x - size.width / 2;
  const sy = point.y - size.height / 2;
  const world = TILE_SIZE * 2 ** camera.zoom;
  const x = center.x + sx * Math.cos(angle) - sy * Math.sin(angle);
  const y = center.y + sx * Math.sin(angle) + sy * Math.cos(angle);
  return [(x / world) * 360 - 180, (Math.atan(Math.sinh(Math.PI - (2 * Math.PI * y) / world)) * 180) / Math.PI];
};

export type OpenCardInput = {
  card: MapSize;
  insets: { top?: number; bottom?: number };
  pinScale: number;
  size: MapSize;
  tip: { x: number; y: number };
};

const CARD_GAP = 16;
const CARD_EDGE = 12;
const CARD_POINTER_REACH = 24;
const OPEN_SCALE = 1.14;

// A card sits under its pin, or over it when the feed leaves no room below. It
// slides sideways to stay on screen, but never so far that it leaves its pin.
export const placeOpenCard = ({ card, insets, pinScale, size, tip }: OpenCardInput) => {
  const half = card.width / 2;
  let shiftX = 0;
  if (tip.x - half < CARD_EDGE) shiftX = CARD_EDGE - (tip.x - half);
  if (tip.x + half > size.width - CARD_EDGE) shiftX = size.width - CARD_EDGE - (tip.x + half);
  const reach = Math.max(0, half - CARD_POINTER_REACH);
  shiftX = Math.max(-reach, Math.min(reach, shiftX));
  const headTop = (SPOT_PIN.MIDDLE + SPOT_PIN.DISK) * pinScale * OPEN_SCALE;
  const roomBelow = tip.y + CARD_GAP + card.height <= size.height - (insets.bottom ?? 0);
  const roomAbove = tip.y - headTop - CARD_GAP - card.height >= (insets.top ?? 0);
  const above = !roomBelow && roomAbove;
  const top = above ? tip.y - headTop - CARD_GAP - card.height : tip.y + CARD_GAP;
  return {
    above,
    shiftX,
    box: {
      left: tip.x + shiftX - half,
      right: tip.x + shiftX + half,
      top,
      bottom: top + card.height,
    },
    offsetY: above ? -(headTop + CARD_GAP) : CARD_GAP,
  };
};

const CARD_CLEARANCE = 14;

// The pins a card really covers.
export const pinsUnderCard = <T extends Located>(
  spots: T[],
  card: { left: number; right: number; top: number; bottom: number },
  camera: MapCamera,
  size: MapSize,
  pinScale: number,
  offsetOf: (spot: T) => [number, number],
) => {
  const half = SPOT_PIN.DISK * pinScale;
  const headTop = (SPOT_PIN.MIDDLE + SPOT_PIN.DISK) * pinScale;
  return spots.filter((spot) => {
    const point = screenPointOf([spot.longitude, spot.latitude], camera, size);
    const [dx, dy] = offsetOf(spot);
    const x = point.x + dx;
    const y = point.y + dy;
    return (
      x + half > card.left - CARD_CLEARANCE &&
      x - half < card.right + CARD_CLEARANCE &&
      y > card.top - CARD_CLEARANCE &&
      y - headTop < card.bottom + CARD_CLEARANCE
    );
  });
};

export const spotNoteWidth = (title: string) =>
  Math.min(SPOT_NOTE_MAX_WIDTH, Math.ceil(title.length * NOTE_CHAR_WIDTH) + NOTE_PADDING);

type NoteInput<T extends Located> = {
  camera: MapCamera;
  clusters: [number, number][];
  insets: Omit<SpotPreviewViewport, "width" | "height">;
  meetupSoon: (spot: T) => boolean;
  // Where co-located pins were spread to, in pixels.
  offsetOf?: (spot: T) => [number, number];
  // What an open card covers, so no note goes there.
  avoid?: SpotPreviewObstacle[];
  pinScale: number;
  size: MapSize;
  spots: T[];
  // Null for a spot that gets no note.
  title: (spot: T) => string | null;
  userPosition: [number, number] | null;
};

// The spots drawn as lone pins that have room for a note, with how far each
// note slides to stay on screen.
export function placeSpotNotes<T extends Located>({
  camera,
  clusters,
  insets,
  meetupSoon,
  offsetOf,
  avoid = [],
  pinScale,
  size,
  spots,
  title,
  userPosition,
}: NoteInput<T>) {
  const headUp = SPOT_PIN.MIDDLE * pinScale;
  const byId = new Map(spots.map((spot) => [spot.id, spot]));
  const candidates = spots.map((spot) => {
    const { x, y } = screenPointOf([spot.longitude, spot.latitude], camera, size);
    const [dx, dy] = offsetOf?.(spot) ?? [0, 0];
    const text = title(spot);
    return {
      id: spot.id,
      x: x + dx,
      y: y + dy - headUp,
      width: spotNoteWidth(text ?? ""),
      meetupSoon: meetupSoon(spot),
      noteless: text === null,
    };
  });
  const obstacles: SpotPreviewObstacle[] = [...avoid, ...clusters.map((coordinate) => {
    const { x, y } = screenPointOf(coordinate, camera, size);
    return { x, y: y - headUp, radius: 23 * pinScale };
  })];
  if (userPosition) {
    obstacles.push({ ...screenPointOf(userPosition, camera, size), radius: 20 });
  }
  return placeSpotPreviews(
    candidates,
    { ...size, ...insets },
    {
      width: SPOT_NOTE_MAX_WIDTH,
      height: NOTE_HEIGHT,
      lift: NOTE_LIFT * pinScale,
      dotRadius: SPOT_PIN.DISK * pinScale,
    },
    obstacles,
    NOTE_MAX_COUNT,
  ).map(({ id, shiftX }) => ({ spot: byId.get(id) as T, shiftX }));
}
