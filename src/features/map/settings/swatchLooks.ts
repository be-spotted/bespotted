import { colors } from "../../../ui/tokens/webTokens";

// webapp/src/styles/settings.css .settings-swatch looks, so a choice shows
// what it gives. Each theme dot is its theme's own surface, whatever theme is
// on; a map thumb is a scrap of that map: ground and two streets.
const LIGHT = colors.light.canvas;
const BLACK = colors.oled.canvas;

const streets = (street: string) =>
  `linear-gradient(115deg, transparent 46%, ${street} 46% 56%, transparent 56%), linear-gradient(20deg, transparent 60%, ${street} 60% 68%, transparent 68%)`;

export type SwatchLook = { backgroundColor: string; backgroundImage?: string };

export const THEME_SWATCHES = {
  system: { backgroundColor: LIGHT, backgroundImage: `linear-gradient(135deg, ${LIGHT} 50%, ${BLACK} 50%)` },
  light: { backgroundColor: LIGHT },
  dark: { backgroundColor: colors.dark.surfaceRaised },
  oled: { backgroundColor: BLACK },
} as const satisfies Record<string, SwatchLook>;

export const MAP_SWATCHES = {
  light: { backgroundColor: "#dfe5dc", backgroundImage: streets("#ffffff") },
  dark: { backgroundColor: "#0d0e15", backgroundImage: streets("#2a2d40") },
} as const satisfies Record<string, SwatchLook>;
