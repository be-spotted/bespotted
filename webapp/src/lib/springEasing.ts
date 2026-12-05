export type SpringConfig = { stiffness: number; damping: number; mass: number };

const STEPS_PER_SAMPLE = 16;

// The position of a spring released at 0 toward 1, sampled evenly over
// `durationMs`. The last sample is the rest position, so a curve built from
// it always ends where it should. `speed` is how fast it already moves at the
// release, in whole distances per second.
export function springSamples(spring: SpringConfig, durationMs: number, samples = 40, speed = 0): number[] {
  const step = durationMs / 1000 / samples / STEPS_PER_SAMPLE;
  const points: number[] = [];
  let position = 0;
  let velocity = speed;
  for (let sample = 0; sample < samples; sample += 1) {
    points.push(Number(position.toFixed(4)));
    for (let i = 0; i < STEPS_PER_SAMPLE; i += 1) {
      const force = -spring.stiffness * (position - 1) - spring.damping * velocity;
      velocity += (force / spring.mass) * step;
      position += velocity * step;
    }
  }
  points.push(1);
  return points;
}

// Without linear() there is no spring and the caller eases instead.
export const supportsLinearEasing = () =>
  typeof window !== "undefined" && (window.CSS?.supports?.("animation-timing-function", "linear(0, 1)") ?? false);

// A spring as a CSS `linear()` easing, for a transition or a Web Animation
// that lasts `durationMs`.
export function springEasing(spring: SpringConfig, durationMs: number, samples = 40): string {
  return `linear(${springSamples(spring, durationMs, samples).join(", ")})`;
}
