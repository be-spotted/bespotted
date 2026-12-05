import type { Spot } from "@shared/app/types";
import { ApiRequestError } from "@shared/lib/api/ApiRequestError";
import type { AdminSpot, AdminSpotListQuery } from "@shared/lib/api/types";

export type AdminSpotSort = NonNullable<AdminSpotListQuery["sort"]>;
export type AdminSpotState = NonNullable<AdminSpotListQuery["state"]>;

// The operator list allows up to 50 per page. The first page fills one
// screen, so it arrives and draws sooner; later pages are larger.
export const BROWSE_LIMIT = 30;
export const BROWSE_FIRST_LIMIT = 12;
export const browseLimit = (firstPage: boolean) => (firstPage ? BROWSE_FIRST_LIMIT : BROWSE_LIMIT);

export type BrowseFilters = { sort: AdminSpotSort; state: AdminSpotState };
export const DEFAULT_BROWSE_FILTERS: BrowseFilters = { sort: "recent", state: "all" };

// Until the operator list exists, the browser reads the signed-in post list:
// newest first ("recent") or its "rising" order for the most active.
export const FALLBACK_SORT: Record<AdminSpotSort, string> = { recent: "recent", active: "rising" };

// A backend without the operator list answers a bare 404 (the route answers
// a missing thing with the `not_found` code), or 405 where only other
// methods exist on the path.
export const missingRoute = (error: unknown) =>
  error instanceof ApiRequestError &&
  ((error.status === 404 && error.code !== "not_found") || error.status === 405);

export type BrowseCursor =
  | { source: "admin"; cursor: string }
  | { source: "fallback"; before: string; id: string };

export type BrowseSource = "admin" | "fallback";

export type BrowsePage = { source: BrowseSource; items: AdminSpot[]; next: BrowseCursor | null };

// The signed-in list's post in the operator list's shape. It holds only
// visible posts, so nothing is hidden, and it names no restriction.
export const fromPublicSpot = (spot: Spot): AdminSpot => ({
  id: spot.id,
  content: spot.caption,
  mediaUrl: spot.mediaUrl ?? spot.imageUrl ?? null,
  imageUrl: spot.imageUrl ?? null,
  imageThumbUrl: spot.imageThumbUrl ?? null,
  imageWidth: spot.imageWidth ?? null,
  imageHeight: spot.imageHeight ?? null,
  visibility: spot.visibility ?? "public",
  isAnonymous: spot.isAnonymous === true,
  authorId: spot.authorId,
  authorHandle: spot.authorHandle ?? null,
  authorName: spot.authorName || null,
  authorRestricted: false,
  authorShadowed: spot.authorShadowed === true,
  createdAt: spot.createdAt,
  expiresAt: spot.expiresAt ?? spot.createdAt,
  latitude: spot.latitude,
  longitude: spot.longitude,
  isMeetup: spot.isMeetup,
  meetupAt: spot.meetupAt ?? null,
  replyCount: spot.repliesCount ?? 0,
  likeCount: spot.likesCount ?? 0,
  hidden: null,
});

export const fallbackNext = (items: readonly AdminSpot[], limit = BROWSE_LIMIT): BrowseCursor | null => {
  if (items.length < limit) return null;
  const last = items[items.length - 1];
  return { source: "fallback", before: last.createdAt, id: last.id };
};

// A post can come back on the next page when the list moved between reads.
export function mergeBrowsePages(pages: readonly BrowsePage[]): AdminSpot[] {
  const seen = new Set<string>();
  const items: AdminSpot[] = [];
  for (const page of pages) {
    for (const item of page.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
  }
  return items;
}

// "ł" has no combining mark to strip, so it is mapped by hand.
const fold = (text: string) =>
  text.toLocaleLowerCase("pl-PL").normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/ł/g, "l");

// The API has no text search, so the box filters the posts already loaded.
export function filterSpots(items: readonly AdminSpot[], query: string): AdminSpot[] {
  const needle = fold(query.trim());
  if (!needle) return [...items];
  return items.filter((spot) =>
    [spot.content, spot.isAnonymous ? "" : spot.authorName ?? "", spot.isAnonymous ? "" : spot.authorHandle ?? ""]
      .some((field) => fold(field).includes(needle)),
  );
}
