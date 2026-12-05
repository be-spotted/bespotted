// The flight down the Odra: the camera follows the water instead of flying a straight arc.
// A B-spline never quite touches its middle points, so a rough line of waypoints cannot
// turn into a jerky camera: position, speed and turning all change without a corner.
const SAMPLES = 400;
const WINDOW = 0.07;
const toRadians = Math.PI / 180;

const spline = (a, b, c, d, t) => {
  const u = 1 - t;
  return (u * u * u * a + (3 * t * t * t - 6 * t * t + 4) * b + (-3 * t * t * t + 3 * t * t + 3 * t + 1) * c + t * t * t * d) / 6;
};

export const createRiverPath = (points) => {
  const held = [points[0], points[0], ...points, points[points.length - 1], points[points.length - 1]];
  const dense = [];
  const spans = held.length - 3;
  const steps = Math.ceil(SAMPLES / spans);
  for (let i = 0; i < spans; i += 1) {
    const [a, b, c, d] = held.slice(i, i + 4);
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      dense.push([spline(a[0], b[0], c[0], d[0], t), spline(a[1], b[1], c[1], d[1], t)]);
    }
  }
  dense.push(points[points.length - 1]);
  const scale = Math.cos(points[0][1] * toRadians);
  const lengths = [0];
  for (let i = 1; i < dense.length; i += 1) {
    lengths.push(lengths[i - 1] + Math.hypot((dense[i][0] - dense[i - 1][0]) * scale, dense[i][1] - dense[i - 1][1]));
  }
  const total = lengths[lengths.length - 1];
  const pointAt = (share) => {
    const target = Math.min(1, Math.max(0, share)) * total;
    let low = 0;
    let high = lengths.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (lengths[middle] < target) low = middle;
      else high = middle;
    }
    const part = (target - lengths[low]) / (lengths[high] - lengths[low] || 1);
    return [dense[low][0] + (dense[high][0] - dense[low][0]) * part, dense[low][1] + (dense[high][1] - dense[low][1]) * part];
  };
  // Averaged over a long stretch of river, so a bend turns the camera gradually.
  const bearingAt = (share) => {
    const from = pointAt(share - WINDOW);
    const to = pointAt(share + WINDOW);
    return Math.atan2((to[0] - from[0]) * scale, to[1] - from[1]) / toRadians;
  };
  return { pointAt, bearingAt };
};

export const turnBetween = (from, to, share) => from + ((((to - from + 540) % 360) - 180) * share);
