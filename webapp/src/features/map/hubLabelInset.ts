import type { Map as MaplibreMap } from "maplibre-gl";

// Room a place name keeps from the map's left and right edges.
const EDGE_INSET_PX = 12;
// Room a place name keeps from a control that floats over the map.
const CONTROL_GAP_PX = 4;
// What floats over the map: its own controls, the search and feed pills, the
// account buttons, "+" and locate, and the stale-list note.
const FLOATING_CONTROLS =
  ".maplibregl-ctrl, .search-surface, .category-chips > *, .top-action-button, .map-fab-stack > *, .map-primary-fab, .feed-stale-floating";

type Box = { left: number; top: number; right: number; bottom: number };

const touches = (a: Box, b: Box) =>
  a.left < b.right + CONTROL_GAP_PX &&
  a.right > b.left - CONTROL_GAP_PX &&
  a.top < b.bottom + CONTROL_GAP_PX &&
  a.bottom > b.top - CONTROL_GAP_PX;

// A square near the edge keeps its place, and only its name slides back
// inside the map, so "Poznań +1" is never cut to "oznań +1". A name that
// would sit under a floating control, or whose square is off the map, fades
// out until the map moves it clear
// (docs/UI_GUIDELINES.md "Map language"). The shift is a transform on the
// note, so nothing else moves. Few hubs show at once (the country level's
// cities, a city's areas), so measuring each frame is cheap.
export function keepHubLabelsInside(map: MaplibreMap) {
  const container = map.getContainer();
  const screen = container.closest(".map-screen") ?? container;
  let frame = 0;
  const fit = () => {
    frame = 0;
    const box = container.getBoundingClientRect();
    const controls = [...screen.querySelectorAll<HTMLElement>(FLOATING_CONTROLS)]
      .map((control) => control.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0);
    for (const note of container.querySelectorAll<HTMLElement>(".place-hub-note")) {
      const previous = Number(note.dataset.insetShift ?? 0);
      const rect = note.getBoundingClientRect();
      const left = rect.left - previous;
      const right = rect.right - previous;
      let shift = 0;
      if (left < box.left + EDGE_INSET_PX) shift = box.left + EDGE_INSET_PX - left;
      else if (right > box.right - EDGE_INSET_PX) shift = box.right - EDGE_INSET_PX - right;
      shift = Math.round(shift);
      const placed = { left: left + shift, right: right + shift, top: rect.top, bottom: rect.bottom };
      const hub = note.closest(".place-hub");
      const square = hub?.querySelector(".place-hub-square")?.getBoundingClientRect();
      const squareX = square ? (square.left + square.right) / 2 : (left + right) / 2;
      // A name whose square is off the map does not slide in alone.
      const offMap = squareX < box.left || squareX > box.right;
      hub?.classList.toggle("is-under-control", offMap || controls.some((control) => touches(placed, control)));
      if (shift === previous) continue;
      note.dataset.insetShift = String(shift);
      note.style.translate = shift ? `${shift}px 0` : "";
    }
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(fit);
  };
  map.on("move", schedule);
  map.on("idle", schedule);
  schedule();
  return () => {
    if (frame) cancelAnimationFrame(frame);
    map.off("move", schedule);
    map.off("idle", schedule);
  };
}
