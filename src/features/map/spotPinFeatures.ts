import { SPOT_PIN, SPOT_PIN_COLORS, spotPinBadgeImageName, spotPinImageName, type SpotPinLook } from "./spotPin";

// Pins on a phone, the same size as the landing page on a phone.
export const SPOT_PIN_SCALE = 0.8;
const TIME_FONT = 11.5;
// A date such as "21 lis" is wider than an hour: it shrinks to fit the face,
// as on the web (spotPinImages.ts TIME_MAX_WIDTH). Map text cannot be
// measured, so its width is estimated from bold glyph widths, in ems.
const TIME_MAX_WIDTH = SPOT_PIN.FACE * 2 - 5;
const glyphWidth = (char: string) => {
  if (/\d/.test(char)) return 0.57;
  if (char === " ") return 0.26;
  if (/[.:]/.test(char)) return 0.3;
  if (/[ijlrtf]/.test(char)) return 0.38;
  if (/[mw]/.test(char)) return 0.85;
  return /[A-ZĄĆĘŁŃÓŚŹŻ]/.test(char) ? 0.66 : 0.58;
};
export const timeTextSize = (label: string) => {
  const width = Array.from(label).reduce((sum, char) => sum + glyphWidth(char), 0) * TIME_FONT;
  return (width > TIME_MAX_WIDTH ? (TIME_FONT * TIME_MAX_WIDTH) / width : TIME_FONT) * SPOT_PIN_SCALE;
};
const INITIAL_TEXT_SIZE = 16 * SPOT_PIN_SCALE;
const TIP_OFFSET = SPOT_PIN.HEIGHT - SPOT_PIN.TIP;

const textOf = (look: SpotPinLook) => (look.face.kind === "anonymous" ? "" : look.face.label);

// Native layers show images, so a pin is an image plus its text and its badge.
// Icon offsets are multiplied by the icon size, text offsets are in ems.
export const spotPinProperties = (look: SpotPinLook, [x, y]: [number, number]) => {
  const textSize = look.face.kind === "time" ? timeTextSize(look.face.label) : INITIAL_TEXT_SIZE;
  const middle = y - SPOT_PIN.MIDDLE * SPOT_PIN_SCALE;
  return {
    pinImage: spotPinImageName(look.kind, look.face.kind, look.life),
    pinIconOffset: [x / SPOT_PIN_SCALE, TIP_OFFSET + y / SPOT_PIN_SCALE],
    pinText: textOf(look),
    pinTextSize: textSize,
    pinTextColor:
      look.face.kind !== "time"
        ? SPOT_PIN_COLORS.onPerson
        : look.kind === "meetup"
          ? SPOT_PIN_COLORS.meetup
          : SPOT_PIN_COLORS.post,
    pinTextOffset: [x / textSize, middle / textSize],
    ...(look.badge
      ? {
          pinBadge: spotPinBadgeImageName(look.badge),
          pinBadgeOffset: [
            x / SPOT_PIN_SCALE + SPOT_PIN.BADGE_X,
            y / SPOT_PIN_SCALE - SPOT_PIN.MIDDLE + SPOT_PIN.BADGE_Y,
          ],
        }
      : {}),
  };
};
