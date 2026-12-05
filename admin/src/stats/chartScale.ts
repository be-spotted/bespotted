// Counts only: steps are whole numbers and the axis always starts at zero.
const STEPS = [1, 2, 5];

export type CountScale = { max: number; ticks: number[] };

export function countScale(maxValue: number, maxIntervals = 4): CountScale {
  if (maxValue <= 0) return { max: 1, ticks: [0] };
  const rough = maxValue / maxIntervals;
  let magnitude = 1;
  while (magnitude * 10 <= rough) magnitude *= 10;
  let step = magnitude;
  for (const base of [...STEPS, 10]) {
    step = base * magnitude;
    if (step >= rough) break;
  }
  const max = Math.ceil(maxValue / step) * step;
  const ticks: number[] = [];
  for (let value = 0; value <= max; value += step) ticks.push(value);
  return { max, ticks };
}

const LABEL_EVERY = [1, 2, 3, 7, 14];

// How many days apart the date labels sit so they do not collide. Labels are
// counted back from the newest day, so today always has one.
export function labelEvery(dayCount: number, plotWidth: number, minGap = 56) {
  const slot = plotWidth / Math.max(dayCount, 1);
  return LABEL_EVERY.find((every) => every * slot >= minGap) ?? LABEL_EVERY[LABEL_EVERY.length - 1];
}

export const labelledIndexes = (dayCount: number, every: number) => {
  const indexes: number[] = [];
  for (let index = dayCount - 1; index >= 0; index -= every) indexes.push(index);
  return indexes.reverse();
};

// Bars stay thin: at most 24px, and never wider than 70% of their slot.
export const barWidth = (slot: number) => Math.max(2, Math.min(24, Math.floor(slot * 0.7)));
