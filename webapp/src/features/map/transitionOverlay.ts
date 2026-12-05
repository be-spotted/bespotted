import type { Map as MaplibreMap } from "maplibre-gl";

import { SPOT_PIN } from "@shared/features/map/spotPin";

import { drawPinImage, PIN_ANCHOR_OFFSET } from "./spotPinImages";

// One frame of a marker copy: where it is on the map and how much of it shows.
export type CopyFrame = {
  image: string;
  latitude: number;
  longitude: number;
  offset: readonly [number, number];
  alpha: number;
  // Width and height as shares of the pin's size, from its tip.
  scale?: readonly [number, number];
};

// The map's image version it was taken from: a picture that loads later
// replaces the letter in the map's image, and then in the copy's. Only the
// copy at the size on screen is kept, so a frame only copies pixels and a
// phone's canvas memory holds one drawing per image.
type CopyImage = { version: number; scaled: HTMLCanvasElement | null };

type Box = { left: number; top: number; right: number; bottom: number };

const grow = (box: Box | null, left: number, top: number, width: number, height: number): Box => ({
  left: Math.min(box?.left ?? left, left),
  top: Math.min(box?.top ?? top, top),
  right: Math.max(box?.right ?? left + width, left + width),
  bottom: Math.max(box?.bottom ?? top + height, top + height),
});

const MAX_IMAGES = 240;

type StyleImage = ReturnType<MaplibreMap["getImage"]>;

// The map already holds the drawing of every marker it lays out, so a copy
// takes those pixels and paints a pin itself only when the map has none.
const canvasOf = (image: StyleImage) => {
  const { width, height, data } = image.data;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pixels = new Uint8ClampedArray(data);
  canvas.getContext("2d")?.putImageData(new ImageData(pixels, width, height), 0, 0);
  return canvas;
};

// One canvas over the map, under the DOM markers (hubs, notes, the open pin),
// that draws the moving copies of pins and squares exactly where the map would.
export function createTransitionOverlay(map: MaplibreMap) {
  const canvas = document.createElement("canvas");
  canvas.className = "map-transition-overlay";
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d");
  const images = new Map<string, CopyImage>();
  let ratio = 1;
  let shown = false;
  let dirty: Box | null = null;

  // iOS counts canvas memory until a canvas is sized to nothing.
  const free = (entry: CopyImage | undefined) => {
    if (entry?.scaled) entry.scaled.width = entry.scaled.height = 0;
  };

  const imageOf = (id: string, width: number, height: number) => {
    const image = map.hasImage(id) ? map.getImage(id) : null;
    const version = image?.data ? (image.version ?? 0) : -1;
    const cached = images.get(id);
    if (cached?.version === version && cached.scaled?.width === width && cached.scaled.height === height) return cached.scaled;
    const source = version >= 0 && image ? canvasOf(image) : drawPinImage(id);
    if (!source) return null;
    const scaled = document.createElement("canvas");
    scaled.width = width;
    scaled.height = height;
    const context = scaled.getContext("2d");
    if (context) {
      context.imageSmoothingQuality = "high";
      context.drawImage(source, 0, 0, width, height);
    } else scaled.width = scaled.height = 0;
    source.width = source.height = 0;
    if (!context) return null;
    free(cached);
    images.delete(id);
    if (images.size >= MAX_IMAGES) {
      const oldest = images.keys().next().value as string;
      free(images.get(oldest));
      images.delete(oldest);
    }
    images.set(id, { version, scaled });
    return scaled;
  };

  const sizeOf = (pinScale: number) => ({
    width: Math.round(SPOT_PIN.WIDTH * pinScale * ratio),
    height: Math.round(SPOT_PIN.HEIGHT * pinScale * ratio),
  });

  // Sized from the map canvas's own attributes and inline size, which need no
  // layout pass.
  const fit = () => {
    const source = map.getCanvas();
    if (!canvas.isConnected) source.after(canvas);
    ratio = map.getPixelRatio();
    if (canvas.width !== source.width || canvas.height !== source.height) {
      canvas.width = source.width;
      canvas.height = source.height;
      dirty = null;
    }
    canvas.style.width = source.style.width;
    canvas.style.height = source.style.height;
  };

  return {
    // Warms the drawings at the start, so no frame pays for them.
    prepare: (ids: Iterable<string>, pinScale: number) => {
      ratio = map.getPixelRatio();
      const { width, height } = sizeOf(pinScale);
      for (const id of ids) imageOf(id, width, height);
    },
    // In device pixels, on whole pixels, and clearing only what the last frame
    // drew, so a frame is a few plain copies.
    draw: (frames: CopyFrame[], pinScale: number) => {
      if (!context) return;
      fit();
      shown = true;
      if (dirty) context.clearRect(dirty.left, dirty.top, dirty.right - dirty.left, dirty.bottom - dirty.top);
      dirty = null;
      const { width, height } = sizeOf(pinScale);
      for (const frame of frames) {
        if (frame.alpha <= 0) continue;
        const image = imageOf(frame.image, width, height);
        if (!image) continue;
        const point = map.project([frame.longitude, frame.latitude]);
        const left = Math.round((point.x + frame.offset[0] * pinScale) * ratio - width / 2);
        const top = Math.round((point.y + (PIN_ANCHOR_OFFSET + frame.offset[1]) * pinScale) * ratio) - height;
        context.globalAlpha = Math.min(1, frame.alpha);
        if (frame.scale) {
          // The tip stays on its place; the drawing is that far down the image.
          const tip = height - PIN_ANCHOR_OFFSET * pinScale * ratio;
          const scaledWidth = width * frame.scale[0];
          const scaledLeft = left + (width - scaledWidth) / 2;
          const scaledTop = top + tip * (1 - frame.scale[1]);
          context.drawImage(image, scaledLeft, scaledTop, scaledWidth, height * frame.scale[1]);
          dirty = grow(dirty, left, Math.floor(Math.min(top, scaledTop)), width, Math.ceil(height * Math.max(1, frame.scale[1])) + 1);
          continue;
        }
        context.drawImage(image, left, top);
        dirty = grow(dirty, left, top, width, height);
      }
      context.globalAlpha = 1;
    },
    // A zero-sized canvas holds no memory while nothing moves.
    clear: () => {
      if (!shown) return;
      shown = false;
      dirty = null;
      canvas.width = 0;
      canvas.height = 0;
    },
    remove: () => {
      canvas.remove();
      for (const entry of images.values()) free(entry);
      images.clear();
    },
  };
}

export type TransitionOverlay = ReturnType<typeof createTransitionOverlay>;
