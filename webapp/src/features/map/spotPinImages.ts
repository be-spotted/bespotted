import { mdiIncognito } from "@mdi/js";
import type { Map as MaplibreMap } from "maplibre-gl";

import type { AppLanguage, Spot } from "@shared/app/types";
import {
  HUB_PIN,
  hubCountLabel,
  SPOT_PIN,
  SPOT_PIN_COLORS as COLOR,
  spotPinLook,
  type SpotPinLook,
} from "@shared/features/map/spotPin";

import { pinPictureSource } from "@shared/features/map/spotPinPicture";
import { onPinPictureReady, PIN_IMAGE_SCALE, pictureKeyFor, pinPicture, pinPictureFailed } from "./pinPictureStore";
import { idleQueue } from "./idleQueue";

// The markers as images the map draws, so they never lag behind it. Images are
// made when a tile first needs one, and shared between pins that look the same.
const SCALE = PIN_IMAGE_SCALE;
const { WIDTH, HEIGHT, TIP, MIDDLE, DISK, RING, RING_WIDTH, FACE } = SPOT_PIN;
const CENTER = { x: WIDTH / 2, y: TIP - MIDDLE };
const PIN_PREFIX = "spot-pin:";
export const HUB_IMAGE_PREFIX = "spot-hub:";
const ANONYMOUS_ICON = new Path2D(mdiIncognito);
const ICON_SCALE = 1.125;
const ICON_SIZE = 24 * ICON_SCALE;

export const PIN_ANCHOR_OFFSET = HEIGHT - TIP;
const TIME_FONT = 11.5;
// A date such as "21 Nov" is wider than an hour: it shrinks to fit the face.
const TIME_MAX_WIDTH = FACE * 2 - 5;

// The face is plain while the picture loads, and falls back to the letter or
// icon in `face` only when there is no picture or it cannot load.
export type PinLook = SpotPinLook & { picture?: string };

type PinLookSpot = Parameters<typeof spotPinLook>[0] &
  Pick<
    Spot,
    "authorAvatar" | "authorAvatarSmallUrl" | "imageUrl" | "imageSmallUrl" | "mediaKind" | "mediaUrl"
  >;

// Pins are painted outside React; the page's language is the interface's
// (useFeedController sets it), so a date on a pin reads in it.
const pageLanguage = (): AppLanguage => (document.documentElement.lang === "en" ? "en" : "pl");

export const pinLookOf = (spot: PinLookSpot, now: number): PinLook => {
  const look = spotPinLook(spot, now, pageLanguage());
  const source = pinPictureSource(spot, look.face.kind);
  const picture = source ? pictureKeyFor(source) : null;
  return picture ? { ...look, picture } : look;
};

// On the light map the dark disk read as a heavy black ring, so there it is
// white with a 20% black track. Read when a pin is painted: switching the map
// loads a new style, which drops the images and paints them again
// (mapHandle.ts marks the tone first).
const LIGHT_DISK = { disk: "#ffffff", track: "rgba(0, 0, 0, 0.2)" } as const;
const pinDisk = () =>
  document.documentElement.dataset.mapTone === "light" ? LIGHT_DISK : { disk: COLOR.disk, track: COLOR.track };

// Read once: asking for a computed style on every image would force a style pass.
let family = "";
const fontFamily = () => {
  family ||=
    getComputedStyle(document.documentElement).getPropertyValue("--bs-font").trim() || "system-ui, sans-serif";
  return family;
};

const newContext = (options?: CanvasRenderingContext2DSettings) => {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * SCALE;
  canvas.height = HEIGHT * SCALE;
  const ctx = canvas.getContext("2d", options) as CanvasRenderingContext2D;
  ctx.scale(SCALE, SCALE);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  return ctx;
};

const dropShadow = (ctx: CanvasRenderingContext2D) => {
  ctx.shadowColor = COLOR.shadow;
  ctx.shadowBlur = 5 * SCALE;
  ctx.shadowOffsetY = 2 * SCALE;
};

const circle = (ctx: CanvasRenderingContext2D, radius: number) => {
  ctx.beginPath();
  ctx.arc(CENTER.x, CENTER.y, radius, 0, Math.PI * 2);
};

const stem = (ctx: CanvasRenderingContext2D, top: number) => {
  ctx.beginPath();
  ctx.moveTo(CENTER.x - 6, top);
  ctx.lineTo(CENTER.x + 6, top);
  ctx.lineTo(CENTER.x, TIP);
  ctx.closePath();
  ctx.fill();
};

const drawFace = (ctx: CanvasRenderingContext2D, look: PinLook, color: string, font: string) => {
  const { face } = look;
  ctx.save();
  circle(ctx, FACE);
  ctx.clip();
  const picture = look.picture ? pinPicture(look.picture) : null;
  if (picture) {
    const { image, x, y, size } = picture;
    ctx.drawImage(image, x, y, size, size, CENTER.x - FACE, CENTER.y - FACE, FACE * 2, FACE * 2);
    ctx.restore();
    return;
  }
  if (look.picture && !pinPictureFailed(look.picture)) {
    ctx.fillStyle = COLOR.pending;
    ctx.fillRect(CENTER.x - FACE, CENTER.y - FACE, FACE * 2, FACE * 2);
    ctx.restore();
    return;
  }
  ctx.fillStyle =
    face.kind === "time" ? COLOR.time : face.kind === "anonymous" ? COLOR.anonymous : COLOR.person;
  ctx.fillRect(CENTER.x - FACE, CENTER.y - FACE, FACE * 2, FACE * 2);
  if (face.kind === "anonymous") {
    ctx.translate(CENTER.x - ICON_SIZE / 2, CENTER.y - ICON_SIZE / 2);
    ctx.scale(ICON_SCALE, ICON_SCALE);
    ctx.fillStyle = COLOR.anonymousIcon;
    ctx.fill(ANONYMOUS_ICON);
  } else if (face.kind === "time") {
    ctx.fillStyle = color;
    ctx.font = `700 ${TIME_FONT}px ${font}`;
    const width = ctx.measureText(face.label).width;
    if (width > TIME_MAX_WIDTH) ctx.font = `700 ${(TIME_FONT * TIME_MAX_WIDTH) / width}px ${font}`;
    ctx.fillText(face.label, CENTER.x, CENTER.y + 0.5);
  } else {
    ctx.fillStyle = COLOR.onPerson;
    ctx.font = `600 16px ${font}`;
    ctx.fillText(face.label, CENTER.x, CENTER.y + 0.5);
  }
  ctx.restore();
};

const drawBadge = (ctx: CanvasRenderingContext2D, badge: string, font: string) => {
  const x = CENTER.x + SPOT_PIN.BADGE_X;
  const y = CENTER.y + SPOT_PIN.BADGE_Y;
  ctx.fillStyle = pinDisk().disk;
  ctx.beginPath();
  ctx.arc(x, y, SPOT_PIN.BADGE_EDGE, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLOR.badge;
  ctx.beginPath();
  ctx.arc(x, y, SPOT_PIN.BADGE, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLOR.onBadge;
  ctx.font = `600 10.5px ${font}`;
  ctx.fillText(badge, x, y + 0.5);
};

// The blurred shadow is the slowest part of a pin and the same for every pin
// of a kind, so each shadowed body is drawn once and copied after.
const bodies = new Map<string, HTMLCanvasElement>();
const shadowedBody = (key: string, paint: (ctx: CanvasRenderingContext2D) => void) => {
  let body = bodies.get(key);
  if (!body) {
    const ctx = newContext({ willReadFrequently: true });
    ctx.save();
    dropShadow(ctx);
    paint(ctx);
    ctx.restore();
    body = ctx.canvas;
    bodies.set(key, body);
  }
  return body;
};

const spotBody = (color: string, disk: string) =>
  shadowedBody(`spot:${color}:${disk}`, (ctx) => {
    ctx.fillStyle = color;
    stem(ctx, CENTER.y + DISK - 4);
    ctx.fillStyle = disk;
    circle(ctx, DISK);
    ctx.fill();
  });

const paintSpotPin = (ctx: CanvasRenderingContext2D, look: PinLook) => {
  const color = look.kind === "meetup" ? COLOR.meetup : COLOR.post;
  const font = fontFamily();
  const { disk, track } = pinDisk();
  ctx.drawImage(spotBody(color, disk), 0, 0, WIDTH, HEIGHT);

  ctx.lineWidth = RING_WIDTH;
  ctx.strokeStyle = track;
  circle(ctx, RING);
  ctx.stroke();
  // An empty ring is only its track: a round cap would leave a dot at the top.
  if (look.life > 0) {
    ctx.strokeStyle = color;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(CENTER.x, CENTER.y, RING, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * look.life) / 100);
    ctx.stroke();
  }
  drawFace(ctx, look, color, font);
  if (look.badge) drawBadge(ctx, look.badge, font);
};

// The open pin is its own element over the map, with the same drawing.
export const drawSpotPin = (look: PinLook) => {
  const ctx = newContext();
  paintSpotPin(ctx, look);
  return ctx.canvas;
};

// The same drawing again on a pin already on screen, so what animates it or
// listens on it keeps its element.
export const redrawSpotPin = (canvas: HTMLCanvasElement, look: PinLook) => {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  paintSpotPin(ctx, look);
};

// A hub or a cluster: a square with only its count, because hubs have no photo yet.
const paintHubPin = (ctx: CanvasRenderingContext2D, label: string) => {
  const { SIZE, GAP, RADIUS, EDGE } = HUB_PIN;
  const left = CENTER.x - SIZE / 2;
  const top = TIP - GAP - SIZE;
  const body = shadowedBody("hub", (shadowed) => {
    shadowed.fillStyle = COLOR.hubEdge;
    stem(shadowed, top + SIZE - 1);
    shadowed.beginPath();
    shadowed.roundRect(left, top, SIZE, SIZE, RADIUS);
    shadowed.fill();
  });
  ctx.drawImage(body, 0, 0, WIDTH, HEIGHT);
  ctx.beginPath();
  ctx.roundRect(left + EDGE, top + EDGE, SIZE - EDGE * 2, SIZE - EDGE * 2, RADIUS - EDGE);
  ctx.fillStyle = COLOR.hub;
  ctx.fill();
  ctx.fillStyle = COLOR.onHub;
  ctx.font = `700 ${label.length > 3 ? 13 : label.length > 2 ? 15 : 19}px ${fontFamily()}`;
  ctx.fillText(label, CENTER.x, top + SIZE / 2 + 1);
};

export const drawHubPin = (label: string) => {
  const ctx = newContext();
  paintHubPin(ctx, label);
  return ctx.canvas;
};

export const spotPinImageId = (look: PinLook) => `${PIN_PREFIX}${JSON.stringify(look)}`;
export const hubImageId = (count: number) => `${HUB_IMAGE_PREFIX}${hubCountLabel(count)}`;

const lookOf = (id: string) => JSON.parse(id.slice(PIN_PREFIX.length)) as PinLook;

// A marker's image by its id, for drawing it outside the map.
export const drawPinImage = (id: string) =>
  id.startsWith(PIN_PREFIX)
    ? drawSpotPin(lookOf(id))
    : id.startsWith(HUB_IMAGE_PREFIX)
      ? drawHubPin(id.slice(HUB_IMAGE_PREFIX.length))
      : null;

// One canvas for every image the map asks for, because they are read back at once.
let shared: CanvasRenderingContext2D | null = null;

const imageFor = (id: string) => {
  const isPin = id.startsWith(PIN_PREFIX);
  if (!isPin && !id.startsWith(HUB_IMAGE_PREFIX)) return null;
  shared ??= newContext({ willReadFrequently: true });
  shared.clearRect(0, 0, WIDTH, HEIGHT);
  if (isPin) paintSpotPin(shared, lookOf(id));
  else paintHubPin(shared, id.slice(HUB_IMAGE_PREFIX.length));
  return shared.getImageData(0, 0, WIDTH * SCALE, HEIGHT * SCALE);
};

// Pictures are one image per post, so they leave the map with their post.
const pictureImages = new WeakMap<MaplibreMap, Map<string, Set<string>>>();
const preparing = new WeakMap<MaplibreMap, (id: string) => void>();

// A style reload drops the images, and this makes them again on demand. A pin
// whose picture is still loading shows a plain face, then the picture fills it.
export const watchPinImages = (map: MaplibreMap) => {
  const byPicture = new Map<string, Set<string>>();
  pictureImages.set(map, byPicture);
  const add = (id: string) => {
    const image = imageFor(id);
    if (!image) return;
    map.addImage(id, image, { pixelRatio: SCALE });
    const picture = id.startsWith(PIN_PREFIX) ? lookOf(id).picture : undefined;
    if (!picture) return;
    const ids = byPicture.get(picture) ?? new Set<string>();
    ids.add(id);
    byPicture.set(picture, ids);
  };
  map.setMissingStyleImageResolver(add);
  const prepare = idleQueue(map, (id) => {
    if (map.style && !map.hasImage(id)) add(id);
  });
  preparing.set(map, prepare.add);
  const updates = idleQueue(map, (picture) => {
    let changed = false;
    for (const id of byPicture.get(picture) ?? []) {
      const image = map.hasImage(id) ? imageFor(id) : null;
      if (!image) continue;
      map.updateImage(id, image);
      changed = true;
    }
    // updateImage swaps the texture but does not draw a resting map again, so
    // without this a pin kept its old face until the next pan or zoom.
    if (changed) map.triggerRepaint();
  });
  const stop = onPinPictureReady(updates.add);
  map.once("remove", () => {
    stop();
    prepare.cancel();
    updates.cancel();
  });
};

// Paints these posts' pins ahead, in idle time, so the draw that shows them
// finds them made instead of painting every one in a single task.
export const preparePinImages = (map: MaplibreMap, spots: PinLookSpot[], now: number) => {
  const prepare = preparing.get(map);
  if (!prepare || !map.style) return;
  for (const spot of spots) {
    const id = spotPinImageId(pinLookOf(spot, now));
    if (!map.hasImage(id)) prepare(id);
  }
};

export const forgetPinImages = (map: MaplibreMap, kept: Set<string>) => {
  const byPicture = pictureImages.get(map);
  if (!byPicture) return;
  for (const [picture, ids] of byPicture) {
    for (const id of ids) {
      if (kept.has(id)) continue;
      ids.delete(id);
      if (map.hasImage(id)) map.removeImage(id);
    }
    if (!ids.size) byPicture.delete(picture);
  }
};
