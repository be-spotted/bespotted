import { sheetGrowMotion } from "../tokens/sheetGrowMotion";
import { sheetPullMotion } from "../tokens/sheetPullMotion";
import type { OriginBox } from "./tapOrigin";

// The pure parts of a phone screen growing out of what was tapped
// (webapp/src/ui/sheetGrow.ts), as worklets for the UI thread.

export type GrowWindow = { x: number; y: number; w: number; h: number; r: number };

// The screen (W x H at the window's origin) as a window `share` of the way
// from the control (0) to the whole screen (1): its top starts where the
// control's top is, and the screen's content rides with that top.
export function windowAt(box: OriginBox, width: number, height: number, share: number): GrowWindow {
  "worklet";
  const rest = 1 - share;
  const x = box.left * rest;
  const y = box.top * rest;
  const right = width - (width - box.right) * rest;
  const h = height - (height - (box.bottom - box.top)) * rest;
  return { x, y, w: Math.max(0, right - x), h: Math.max(0, h), r: Math.max(0, box.radius * rest) };
}

// No clip path animates cheaply on Android, so the window is four nested
// screen-sized views that each clip to their own bounds and round one
// corner, moved by transform only: the first holds the window's top left
// corner, then top right, bottom left and bottom right. Their overlap is the
// window. Each shift is relative to the view around it; the last one puts
// the content back where the window's top says.
export function windowShifts(win: GrowWindow, width: number, height: number) {
  "worklet";
  const dw = win.w - width;
  const dh = win.h - height;
  return {
    topLeft: { x: win.x, y: win.y },
    topRight: { x: dw, y: 0 },
    bottomLeft: { x: -dw, y: dh },
    bottomRight: { x: dw, y: 0 },
    content: { x: -(win.x + dw), y: -dh },
  };
}

// The finger's way down that takes the screen all the way back.
export function pullReach(box: OriginBox | null, height: number): number {
  "worklet";
  return box ? Math.max(box.top, sheetPullMotion.minReachPx) : height;
}

// Whether a pull let go here goes back: how far it is, and where its speed
// would carry it (webapp sheetPull.ts pullGoesBack).
export function pullGoesBack(downPx: number, speedPxPerS: number, reachPx: number): boolean {
  "worklet";
  const { closeShare, closePx, projectS } = sheetPullMotion;
  return downPx + Math.max(0, speedPxPerS) * projectS > Math.min(reachPx * closeShare, closePx);
}

// The way back from a pull is shorter by the share already pulled.
export const backMsAfter = (pulled: number) => Math.max(sheetPullMotion.minBackMs, sheetGrowMotion.backMs * (1 - pulled));
