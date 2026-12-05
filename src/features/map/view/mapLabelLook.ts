import { mapColors } from "../../../ui/tokens/webTokens";

export type MapLabelLook = { surface: string; text: string; line: string };

// Names and hints on the map are glass in the map's own tone: dark on a dark
// map, white with dark text on the light one (--bs-map-label and its -light
// twins, swapped by html[data-map-tone="light"] on the web).
export const mapLabelLook = (light: boolean): MapLabelLook =>
  light
    ? { surface: mapColors.mapLabelLight, text: mapColors.onMapLabelLight, line: mapColors.mapLabelLineLight }
    : { surface: mapColors.mapLabel, text: mapColors.onMapLabel, line: mapColors.mapLabelLine };
