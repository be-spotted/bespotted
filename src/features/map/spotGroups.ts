import type { AppLanguage, Spot, SpotWithMetrics } from "../../app/types";
import { compareIds } from "../../lib/compareIds";
import type { HubPlace } from "./placeHubs";
import { hubSpotsInOrder } from "./spotPin";

// A hub or group opened from the map, with the posts it held then.
export type SpotGroup = {
  id: string;
  // The meeting place a hub stands on; another group has none.
  name: string | null;
  place?: HubPlace | null;
  latitude: number;
  longitude: number;
  spots: SpotWithMetrics[];
};

// A hub or group can hold hundreds of posts, so the feed panel lists them, in
// the order the reader picks.
export type SpotGroupSort = "upcoming" | "newest" | "popular";

export const SPOT_GROUP_SORTS: SpotGroupSort[] = ["upcoming", "newest", "popular"];

type SortableSpot = Pick<
  Spot,
  "createdAt" | "id" | "isMeetup" | "meetupAt" | "likesCount" | "repliesCount"
>;

const timeOf = (value?: string | null) => {
  const time = value ? new Date(value).getTime() : Number.NaN;
  return Number.isFinite(time) ? time : 0;
};

const newestFirst = (a: SortableSpot, b: SortableSpot) =>
  timeOf(b.createdAt) - timeOf(a.createdAt) || compareIds(a, b);

const engagement = (spot: SortableSpot) => (spot.repliesCount ?? 0) * 4 + (spot.likesCount ?? 0) * 2;

export const sortSpotGroup = <T extends SortableSpot>(spots: T[], sort: SpotGroupSort, now: number): T[] => {
  if (sort === "upcoming") return hubSpotsInOrder(spots, now);
  if (sort === "newest") return [...spots].sort(newestFirst);
  return [...spots].sort((a, b) => engagement(b) - engagement(a) || newestFirst(a, b));
};

export const SPOT_GROUP_COPY: Record<
  AppLanguage,
  Record<SpotGroupSort | "back" | "sortBy" | "empty", string>
> = {
  pl: {
    upcoming: "Najpierw wydarzenia",
    newest: "Najnowsze",
    popular: "Popularne",
    back: "Wróć do wpisów",
    sortBy: "Sortuj wpisy",
    empty: "Tych wpisów już nie ma.",
  },
  en: {
    upcoming: "Events first",
    newest: "Newest",
    popular: "Popular",
    back: "Back to posts",
    sortBy: "Sort posts",
    empty: "These posts are gone.",
  },
};
