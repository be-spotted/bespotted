import type { Spot } from "../../../app/types";
import type { SpotListParams } from "../../../lib/api/types";
import { feedPageCursor } from "../../spots/spotList";

import { isInFeedArea, type FeedArea } from "./feedArea";
import { coverageOf, type MapCoverage } from "./mapSpotStore";

// The fallback for a backend without the points route (mapPoints.ts).
// One page of the nearest posts reached about 3 km around PWr in November
// 2026, less than a far view shows. While the last post of a page is still
// inside the view, the map asks for the next one for itself, at most this many
// times; the feed list keeps its own paging.
export const MAP_TOP_UP_PAGES = 2;

export type MapTopUpInput = {
  firstPage: Spot[];
  params: SpotListParams;
  // The box the first page was asked for.
  area: FeedArea;
  view: FeedArea | null;
  pageSize: number;
  list: (params: SpotListParams) => Promise<Spot[]>;
  isCurrent: () => boolean;
};

export async function loadMapTopUp({ firstPage, params, area, view, pageSize, list, isCurrent }: MapTopUpInput) {
  const spots: Spot[] = [];
  let page = firstPage;
  for (let count = 0; count < MAP_TOP_UP_PAGES; count += 1) {
    const last = page.at(-1);
    if (!view || !last || page.length < pageSize || !isInFeedArea(last, view)) break;
    try {
      page = await list({ ...params, ...feedPageCursor(page, area.center), limit: pageSize });
    } catch {
      break;
    }
    if (!isCurrent()) return null;
    spots.push(...page);
  }
  if (!spots.length) return null;
  const coverage: MapCoverage = coverageOf(page, area, pageSize);
  return { spots, coverage };
}
