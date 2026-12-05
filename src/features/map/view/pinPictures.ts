import type { Spot } from "../../../app/types";
import { PIN_PICTURE_RADIUS, SPOT_PIN, spotPinFrameName, type SpotPinLook } from "../spotPin";
import { SPOT_PIN_SCALE } from "../spotPinFeatures";

// The square pin copy the server makes of the pin's picture
// (backend media_variants.rs): 96 px, drawn 1:1 as logical pixels by the map.
export const PIN_PICTURE_PX = 96;
export const PIN_PICTURE_SIZE = (2 * PIN_PICTURE_RADIUS * SPOT_PIN_SCALE) / PIN_PICTURE_PX;
const PIN_COPY = /\.pin\.jpg(?:[?#]|$)/;

// The map's image name for a picture, the same across signed links, or null
// for anything but a server pin copy: any other picture may not be square.
export const pinPictureKey = (url?: string | null) => {
  const trimmed = url?.trim();
  if (!trimmed || !PIN_COPY.test(trimmed)) return null;
  return `pin-picture:${trimmed.split(/[?#]/, 1)[0]}`;
};

// A meetup today keeps its hour, as on the web (spotPinPicture.ts).
export const pinShowsPicture = (look: SpotPinLook) => look.face.kind !== "time";

// The picture sits centred on the face, the frame over it with the pin's own
// anchor. Icon offsets are multiplied by the icon size.
export function pinPictureProperties(
  spot: Pick<Spot, "pinPictureUrl">,
  look: SpotPinLook,
  [x, y]: [number, number],
) {
  const key = pinShowsPicture(look) ? pinPictureKey(spot.pinPictureUrl) : null;
  if (!key) return {};
  return {
    pinPicture: key,
    pinFrame: spotPinFrameName(look.kind, look.life),
    pinPictureOffset: [x / PIN_PICTURE_SIZE, (y - SPOT_PIN.MIDDLE * SPOT_PIN_SCALE) / PIN_PICTURE_SIZE],
  };
}

// Every picture the pins of these posts ask for, by image name.
export function pinPictureImages(
  spots: readonly Pick<Spot, "pinPictureUrl">[],
  resolve: (url: string) => string | null,
): Record<string, string> {
  const images: Record<string, string> = {};
  for (const spot of spots) {
    const key = pinPictureKey(spot.pinPictureUrl);
    if (!key || images[key] || !spot.pinPictureUrl) continue;
    const url = resolve(spot.pinPictureUrl);
    if (url) images[key] = url;
  }
  return images;
}
