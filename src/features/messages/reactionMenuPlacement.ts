export type Box = { x: number; y: number; width: number; height: number };
export type Size = { width: number; height: number };

const GAP = 6;
const EDGE = 8;

// webapp/src/features/messages/ReactionMenu.tsx: above the bubble when it
// fits, else under it; on the bubble's own side, kept inside the screen.
export function reactionMenuPlacement(bubble: Box, menu: Size, screen: Size, alignEnd: boolean) {
  const above = bubble.y - GAP - menu.height;
  const top =
    above >= EDGE ? above : Math.max(EDGE, Math.min(bubble.y + bubble.height + GAP, screen.height - menu.height - EDGE));
  const start = alignEnd ? bubble.x + bubble.width - menu.width : bubble.x;
  const left = Math.max(EDGE, Math.min(start, screen.width - menu.width - EDGE));
  return { top, left };
}
