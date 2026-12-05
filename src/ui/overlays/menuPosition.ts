export type Box = { x: number; y: number; width: number; height: number };

export const MENU_GAP = 4;
const EDGE = 8;

// webapp/src/ui/Menu.tsx placement: under the anchor, or above it when it
// would cross the bottom edge; its right edge on the anchor's (or its left
// edge on the anchor's with align "start"), kept inside the window.
export function menuPosition(
  anchor: Box,
  menu: { width: number; height: number },
  window: { width: number; height: number },
  align: "start" | "end" = "end",
) {
  const below = anchor.y + anchor.height + MENU_GAP;
  const top =
    below + menu.height > window.height - EDGE ? Math.max(EDGE, anchor.y - MENU_GAP - menu.height) : below;
  const edge = align === "start" ? anchor.x : anchor.x + anchor.width - menu.width;
  const left = Math.min(Math.max(EDGE, edge), window.width - menu.width - EDGE);
  return { top, left };
}

export const sameBox = (a: Box | null, b: Box) =>
  !!a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
