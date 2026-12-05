import type { MapSize } from "../spotNotePlacement";

export type ScreenBox = { left: number; top: number; right: number; bottom: number };

// What floats over the map on a phone, in map pixels (the map fills the
// screen). The two round buttons of TopBar.tsx (44 each, 8 apart, 10 from the
// corner), the compass and the map sources (MapOrnaments.tsx) and the locate
// and "+" buttons of MapStatusSection.tsx over the card row.
const TOP_EDGE = 10;
const TOP_BUTTON = 44;
const TOP_ACTIONS_WIDTH = TOP_BUTTON * 2 + 8;
export const MAP_FAB = { right: 14, gap: 12, sheetGap: 12, round: 56, primary: 60 } as const;
// The web's 29px compass button with its 1px edge (maplibre .ctrl-group).
export const COMPASS_SIZE = 31;
const COMPASS_MARGIN = 10;
// Below this height the compass joins the top row, left of the round
// buttons (webapp layout.css, max-height 480px), so locate never covers it.
const SHORT_SCREEN = 480;
export const isShortScreen = (height: number) => height <= SHORT_SCREEN;
// The map sources "i", moved to the free top left corner because the cards
// cover the map's bottom (webapp feedCarousel.css), below the status bar.
export const SOURCES_PLACE = { top: 16, left: 10 } as const;
export const SOURCES_SIZE = 26;

export type CompassPlace = { top: number; right: number };

// Both from the map's top, without the status bar.
export const compassPlace = (height: number, belowTopBar: number): CompassPlace =>
  isShortScreen(height)
    ? { top: TOP_EDGE + (TOP_BUTTON - COMPASS_SIZE + 2) / 2, right: COMPASS_MARGIN + TOP_ACTIONS_WIDTH + 8 }
    : { top: belowTopBar + COMPASS_MARGIN, right: COMPASS_MARGIN };

export type MapControlsInput = {
  size: MapSize;
  topInset: number;
  compass: CompassPlace | null;
  // The top of the sheet over the map, from the map's top.
  sheetTop: number;
  // Locate rides the card row only in the map state; "+" only for an account.
  locate: boolean;
  add: boolean;
  // On a short screen the two buttons sit in a row, locate on the left.
  row: boolean;
};

export function mapControlBoxes({ size, topInset, compass, sheetTop, locate, add, row }: MapControlsInput): ScreenBox[] {
  const right = size.width - TOP_EDGE;
  const boxes: ScreenBox[] = [
    { left: right - TOP_ACTIONS_WIDTH, top: topInset + TOP_EDGE, right, bottom: topInset + TOP_EDGE + TOP_BUTTON },
    { left: 0, top: sheetTop, right: size.width, bottom: size.height },
    { left: SOURCES_PLACE.left, top: topInset + SOURCES_PLACE.top, right: SOURCES_PLACE.left + SOURCES_SIZE, bottom: topInset + SOURCES_PLACE.top + SOURCES_SIZE },
  ];
  if (compass) {
    const top = topInset + compass.top;
    boxes.push({ left: size.width - compass.right - COMPASS_SIZE, top, right: size.width - compass.right, bottom: top + COMPASS_SIZE });
  }
  let bottom = sheetTop - MAP_FAB.sheetGap;
  let fabRight = size.width - MAP_FAB.right;
  if (add) {
    boxes.push({ left: fabRight - MAP_FAB.primary, top: bottom - MAP_FAB.primary, right: fabRight, bottom });
    if (row) fabRight -= MAP_FAB.primary + MAP_FAB.gap;
    else bottom -= MAP_FAB.primary + MAP_FAB.gap;
  }
  if (locate) boxes.push({ left: fabRight - MAP_FAB.round, top: bottom - MAP_FAB.round, right: fabRight, bottom });
  return boxes;
}

// Room a place name keeps from a control (webapp hubLabelInset.ts).
const CONTROL_GAP = 4;

export const touchesAny = (box: ScreenBox, controls: readonly ScreenBox[]) =>
  controls.some(
    (control) =>
      box.left < control.right + CONTROL_GAP &&
      box.right > control.left - CONTROL_GAP &&
      box.top < control.bottom + CONTROL_GAP &&
      box.bottom > control.top - CONTROL_GAP,
  );
