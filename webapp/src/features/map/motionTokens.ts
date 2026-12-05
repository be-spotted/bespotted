// The motion tokens of tokens.css, for animations drawn by script.
export type Easing = (share: number) => number;

export type MotionTokens = { base: number; fast: number; ease: Easing };

const FALLBACK = { base: 220, fast: 140, ease: [0.2, 0, 0, 1] as const };

const durationOf = (value: string, fallback: number) => {
  const match = /^([\d.]+)(ms|s)$/.exec(value.trim());
  if (!match) return fallback;
  const amount = Number(match[1]);
  return match[2] === "s" ? amount * 1000 : amount;
};

const pointsOf = (value: string) => {
  const match = /cubic-bezier\(([^)]+)\)/.exec(value);
  const points = match?.[1].split(",").map(Number);
  return points?.length === 4 && points.every(Number.isFinite) ? points : [...FALLBACK.ease];
};

export const cubicBezier = (x1: number, y1: number, x2: number, y2: number): Easing => {
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3;
  return (share) => {
    if (share <= 0) return 0;
    if (share >= 1) return 1;
    let low = 0;
    let high = 1;
    let t = share;
    for (let step = 0; step < 24; step += 1) {
      const x = at(x1, x2, t);
      if (Math.abs(x - share) < 1e-5) break;
      if (x < share) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return at(y1, y2, t);
  };
};

let cached: MotionTokens | null = null;

// Read once: a computed style per frame would force a style pass.
export const motionTokens = (): MotionTokens => {
  if (cached) return cached;
  const style = getComputedStyle(document.documentElement);
  const [x1, y1, x2, y2] = pointsOf(style.getPropertyValue("--bs-ease"));
  cached = {
    base: durationOf(style.getPropertyValue("--bs-duration-base"), FALLBACK.base),
    fast: durationOf(style.getPropertyValue("--bs-duration-fast"), FALLBACK.fast),
    ease: cubicBezier(x1, y1, x2, y2),
  };
  return cached;
};

export const prefersReducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
