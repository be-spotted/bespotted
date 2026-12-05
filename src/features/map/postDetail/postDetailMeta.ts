import type { SpotVisibility } from "../../../app/types";

// One muted line under the open post: when it was posted, the distance, the
// time left only when the post ends soon (as in the feed: weeks left says
// nothing) and, for followers only, the audience. A narrow screen wraps
// between the parts, never inside a date (spotDetail.css .detail-meta-part),
// so the spaces inside a part do not break.
export function detailMetaText(parts: readonly (string | null | undefined | false)[]) {
  return parts
    .filter((part): part is string => !!part)
    .map((part) => part.replace(/ /g, " "))
    .join(" · ");
}

export function detailMetaParts(
  spot: { createdAt: string; distanceKm: number; expiresAt?: string | null; visibility?: SpotVisibility | null },
  format: {
    timestamp: (value: string) => string;
    distance: (spot: { distanceKm: number }) => string;
    timeLeft: (expiresAt: string) => string | null;
    visibility: (visibility?: SpotVisibility | null) => string;
  },
) {
  return [
    format.timestamp(spot.createdAt),
    Number.isFinite(spot.distanceKm) ? format.distance(spot) : null,
    spot.expiresAt ? format.timeLeft(spot.expiresAt) : null,
    spot.visibility === "followers" ? format.visibility(spot.visibility) : null,
  ];
}

// The "more" menu of the open post: edit for its author, report for everyone
// else (a guest's report asks them to sign in).
export function postMenuKeys(spot: { mine?: boolean }, readOnlyGuest: boolean, demo: boolean) {
  const keys: ("edit" | "report")[] = [];
  if (!readOnlyGuest && (spot.mine || demo)) keys.push("edit");
  if (!spot.mine) keys.push("report");
  return keys;
}
