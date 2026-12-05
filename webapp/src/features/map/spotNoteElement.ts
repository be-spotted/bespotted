import type { AppLanguage, SpotWithMetrics } from "@shared/app/types";
import { mapNoteText } from "@shared/features/map/mapPresentation";

export type SpotNoteContent = {
  // Null when the post is too long for a note.
  title: string | null;
  label: string;
};

export type SpotNoteFormatters = {
  formatFeedDistance: (spot: Pick<SpotWithMetrics, "distanceKm">) => string;
  formatFeedTimestamp: (value: string) => string;
  language: AppLanguage;
};

const TAP_SLOP_PX = 6;
const CLICK_AFTER_POINTERUP_MS = 1000;

const spotDistanceText = (spot: SpotWithMetrics, formatters: SpotNoteFormatters) =>
  Number.isFinite(spot.distanceKm) ? formatters.formatFeedDistance(spot) : "";

export const describeSpotNote = (
  spot: SpotWithMetrics,
  formatters: SpotNoteFormatters,
): SpotNoteContent => {
  const title = mapNoteText(spot.caption);
  const age = formatters.formatFeedTimestamp(spot.createdAt);
  return {
    title,
    label: [title, age, spotDistanceText(spot, formatters)].filter(Boolean).join(", "),
  };
};

// A pan that starts on a marker ends on it too; that is not a tap. A finger
// tap is read from its touchend, because Chrome drops the click after maplibre
// prevents the touchmove events of the same touch. The browser's own mousedown
// for that touch is prevented: maplibre takes it for a pan and stops the
// camera move the tap has just started.
export const onMarkerTap = (button: HTMLButtonElement, onTap: () => void) => {
  let down: { id: number; x: number; y: number } | null = null;
  let touchTap = false;
  let pointerEndedAt = Number.NEGATIVE_INFINITY;
  button.addEventListener("pointerdown", (event) => {
    down = event.button === 0 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
    touchTap = false;
  });
  button.addEventListener("pointerup", (event) => {
    if (!down || down.id !== event.pointerId) return;
    const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y) > TAP_SLOP_PX;
    down = null;
    pointerEndedAt = event.timeStamp;
    if (moved) return;
    if (event.pointerType === "touch") touchTap = true;
    else onTap();
  });
  button.addEventListener("pointercancel", () => {
    down = null;
  });
  button.addEventListener(
    "touchend",
    (event) => {
      if (!touchTap) return;
      touchTap = false;
      if (event.cancelable) event.preventDefault();
      onTap();
    },
    { passive: false },
  );
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    // The click that follows a pointerup was already handled there. detail 0
    // is a keyboard or assistive click: always a tap.
    const fromPointer = event.detail !== 0 && event.timeStamp - pointerEndedAt < CLICK_AFTER_POINTERUP_MS;
    if (!fromPointer) onTap();
  });
  button.addEventListener("dblclick", (event) => event.stopPropagation());
};

// The note is plain DOM because maplibre markers own their element; React
// state stays in useSpotNotes.
export function spotNoteElement(spotId: string, content: SpotNoteContent, onOpen: () => void) {
  const root = document.createElement("div");
  root.className = "spot-note";
  root.dataset.spotId = spotId;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "spot-note-body";
  button.setAttribute("aria-label", content.label);
  button.textContent = content.title ?? "";
  onMarkerTap(button, onOpen);
  const tail = document.createElement("span");
  tail.className = "spot-note-tail";
  root.append(button, tail);
  return root;
}

export const setSpotNoteLabel = (root: HTMLElement, label: string) => {
  const button = root.querySelector(".spot-note-body");
  if (button && button.getAttribute("aria-label") !== label) button.setAttribute("aria-label", label);
};

let measure: CanvasRenderingContext2D | null = null;
const NOTE_PADDING = 24;
export const NOTE_MAX_WIDTH = 200;

// How wide a note will be, so a short one can fit where a long one could not.
export const spotNoteWidth = (title: string) => {
  measure ??= document.createElement("canvas").getContext("2d");
  if (!measure) return NOTE_MAX_WIDTH;
  const family = getComputedStyle(document.documentElement).getPropertyValue("--bs-font");
  measure.font = `500 13px ${family}`;
  return Math.min(NOTE_MAX_WIDTH, Math.ceil(measure.measureText(title).width) + NOTE_PADDING);
};
