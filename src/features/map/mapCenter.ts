// The map's center, or a way to read it when it is needed: the web keeps it
// out of state, so a map move does not render the whole screen.
export type MapCenter = [number, number] | (() => [number, number]);

export const readMapCenter = (center: MapCenter): [number, number] =>
  typeof center === "function" ? center() : center;
