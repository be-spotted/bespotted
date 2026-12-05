export const LONG_PRESS_MS = 450;
export const DOUBLE_TAP_MS = 350;
const TAP_SLOP = 40;

export type Tap = { at: number; x: number; y: number };

// webapp/src/features/messages/useBubbleGestures.ts: a second tap near the
// first and within 350ms is a double tap. It returns what to remember next:
// nothing after a double tap, so a third tap starts over.
export function nextTap(last: Tap | null, tap: Tap): { double: boolean; remember: Tap | null } {
  const near = !!last && Math.hypot(tap.x - last.x, tap.y - last.y) < TAP_SLOP;
  if (last && near && tap.at - last.at < DOUBLE_TAP_MS) return { double: true, remember: null };
  return { double: false, remember: tap };
}
