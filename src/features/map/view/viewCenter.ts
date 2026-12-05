type Point = [number, number];

const mercatorY = (latitude: number) => Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360));
const latitudeOf = (y: number) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90;

// The point in the middle of the map's view. MapLibre Native keeps the padding
// of the last camera move (a card's focus), and its own center is then the
// middle of the padded box, while the hit tests, the place names and a camera
// put back later all count from the middle of the view.
export function viewCenterOf([west, south, east, north]: readonly [number, number, number, number], fallback: Point): Point {
  if (![west, south, east, north].every(Number.isFinite) || !(east > west) || !(north > south)) return fallback;
  return [(west + east) / 2, latitudeOf((mercatorY(south) + mercatorY(north)) / 2)];
}
