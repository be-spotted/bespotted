/** Where an open control starts and where its group ends, in the form's scroll content. */
export type PanelReveal = { top: number; end: number };

const MARGIN = 16;

/** How far the form scrolls to show a group's end without losing its start; 0 when it fits. */
export function revealDistance(reveal: PanelReveal, scrollY: number, viewHeight: number): number {
  return Math.max(0, Math.min(reveal.end + MARGIN - (scrollY + viewHeight), reveal.top - MARGIN - scrollY));
}
