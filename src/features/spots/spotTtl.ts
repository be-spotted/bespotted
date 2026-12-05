import type { Spot } from "../../app/types";

export type SpotTtlOption = { hours: number };

export const closestTtl = (spot: Spot, options: SpotTtlOption[]) => {
  const expiresAt = spot.expiresAt ? new Date(spot.expiresAt).getTime() : Number.NaN;
  const remainingHours = Number.isFinite(expiresAt)
    ? Math.max(1, (expiresAt - Date.now()) / 3_600_000)
    : 72;
  return options.reduce(
    (closest, option) =>
      Math.abs(option.hours - remainingHours) <
      Math.abs(closest.hours - remainingHours)
        ? option
        : closest,
    options[0] ?? { hours: 72 },
  ).hours;
};

// An edit keeps the spot's expiry unless the owner picked another lifetime.
// Saving an expired spot still renews it, as it did before.
export const editedSpotTtlHours = (
  spot: Spot,
  openedTtlHours: number | null,
  ttlHours: number,
) => {
  const expiresAt = spot.expiresAt ? new Date(spot.expiresAt).getTime() : Number.NaN;
  const expired = Number.isFinite(expiresAt) && expiresAt <= Date.now();
  return expired || ttlHours !== openedTtlHours ? ttlHours : undefined;
};
