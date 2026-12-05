type Viewport = { height: number; offsetTop: number; scale: number };

// Smaller differences are a browser bar that hides or shows, not a keyboard.
const KEYBOARD_MIN_PX = 120;

/** The box the soft keyboard leaves free, or null when no keyboard is up. */
export function keyboardFrame(layoutHeight: number, viewport: Viewport) {
  if (viewport.scale !== 1 || layoutHeight - viewport.height < KEYBOARD_MIN_PX) return null;
  return { top: Math.round(viewport.offsetTop), height: Math.round(viewport.height) };
}
