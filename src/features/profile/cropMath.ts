export type CropSize = { width: number; height: number };
export type CropPoint = { x: number; y: number };
export type CropRect = CropPoint & CropSize;
export type CropView = { zoom: number; offset: CropPoint };
export type CropKind = "avatar" | "cover";

export const MIN_CROP_ZOOM = 1;
export const MAX_CROP_ZOOM = 4;

// The cover is shown at 3:1 on the profile, the same aspect the phone app asks for.
export const CROP_ASPECT: Record<CropKind, number> = { avatar: 1, cover: 3 };
export const CROP_OUTPUT: Record<CropKind, CropSize> = {
  avatar: { width: 512, height: 512 },
  cover: { width: 1500, height: 500 },
};

export const INITIAL_CROP_VIEW: CropView = { zoom: MIN_CROP_ZOOM, offset: { x: 0, y: 0 } };

export const clampZoom = (zoom: number) =>
  Number.isFinite(zoom) ? Math.min(MAX_CROP_ZOOM, Math.max(MIN_CROP_ZOOM, zoom)) : MIN_CROP_ZOOM;

const coverScale = (image: CropSize, frame: CropSize) =>
  Math.max(frame.width / image.width, frame.height / image.height);

export const displayScale = (image: CropSize, frame: CropSize, zoom: number) =>
  coverScale(image, frame) * clampZoom(zoom);

const clampAxis = (value: number, imageLength: number, frameLength: number) => {
  const slack = Math.max(0, (imageLength - frameLength) / 2);
  return Math.min(slack, Math.max(-slack, value));
};

// Offset is where the image centre sits relative to the frame centre, in frame
// pixels. The image must always cover the whole frame.
export const clampView = (view: CropView, image: CropSize, frame: CropSize): CropView => {
  const zoom = clampZoom(view.zoom);
  const scale = displayScale(image, frame, zoom);
  return {
    zoom,
    offset: {
      x: clampAxis(view.offset.x, image.width * scale, frame.width),
      y: clampAxis(view.offset.y, image.height * scale, frame.height),
    },
  };
};

export const panView = (view: CropView, delta: CropPoint, image: CropSize, frame: CropSize) =>
  clampView(
    { zoom: view.zoom, offset: { x: view.offset.x + delta.x, y: view.offset.y + delta.y } },
    image,
    frame,
  );

// Zooms so the image point under `anchor` (frame pixels from the frame centre) stays put.
export const zoomViewAt = (
  view: CropView,
  nextZoom: number,
  anchor: CropPoint,
  image: CropSize,
  frame: CropSize,
): CropView => {
  const ratio =
    displayScale(image, frame, nextZoom) / displayScale(image, frame, view.zoom);
  return clampView(
    {
      zoom: nextZoom,
      offset: {
        x: anchor.x - (anchor.x - view.offset.x) * ratio,
        y: anchor.y - (anchor.y - view.offset.y) * ratio,
      },
    },
    image,
    frame,
  );
};

// Keeps the same crop when the frame is laid out at a new size.
export const rescaleView = (view: CropView, from: CropSize, to: CropSize): CropView => {
  if (!from.width || !to.width) return view;
  const ratio = to.width / from.width;
  return { zoom: view.zoom, offset: { x: view.offset.x * ratio, y: view.offset.y * ratio } };
};

export const sourceRect = (view: CropView, image: CropSize, frame: CropSize): CropRect => {
  const { zoom, offset } = clampView(view, image, frame);
  const scale = displayScale(image, frame, zoom);
  const width = Math.min(image.width, frame.width / scale);
  const height = Math.min(image.height, frame.height / scale);
  const x = image.width / 2 - (frame.width / 2 + offset.x) / scale;
  const y = image.height / 2 - (frame.height / 2 + offset.y) / scale;
  return {
    x: Math.min(image.width - width, Math.max(0, x)),
    y: Math.min(image.height - height, Math.max(0, y)),
    width,
    height,
  };
};

// Never upscales: a small photo stays at its own resolution.
export const outputSize = (rect: CropRect, target: CropSize): CropSize => {
  const factor = Math.min(1, rect.width / target.width, rect.height / target.height);
  return {
    width: Math.max(1, Math.round(target.width * factor)),
    height: Math.max(1, Math.round(target.height * factor)),
  };
};
