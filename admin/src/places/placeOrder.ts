import type { PlaceHubOverride } from "@shared/features/map/placeHubs";
import { containingHub } from "@shared/features/map/placeTree";

export type ListedPlace = { hub: PlaceHubOverride; depth: number; parent: PlaceHubOverride | null };

const title = (hub: PlaceHubOverride) => hub.name ?? hub.sourceName ?? hub.id;
const byTitle = (a: PlaceHubOverride, b: PlaceHubOverride) => title(a).localeCompare(title(b), "pl");

// Custom circles as a tree, each child under the smallest circle holding it;
// renamed and hidden map hubs after them, by name.
export function orderPlaces(hubs: readonly PlaceHubOverride[]): ListedPlace[] {
  const circles = hubs.filter((hub) => hub.kind === "custom");
  const parents = new Map(circles.map((hub) => [hub.id, containingHub(hub, circles)]));
  const children = (parentId: string | null) =>
    circles.filter((hub) => (parents.get(hub.id)?.id ?? null) === parentId).sort(byTitle);
  const listed: ListedPlace[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const hub of children(parentId)) {
      if (listed.some((row) => row.hub.id === hub.id)) continue;
      listed.push({ hub, depth, parent: parents.get(hub.id) ?? null });
      walk(hub.id, depth + 1);
    }
  };
  walk(null, 0);
  const others = hubs.filter((hub) => hub.kind !== "custom").sort((a, b) => a.kind.localeCompare(b.kind) || byTitle(a, b));
  return [...listed, ...others.map((hub) => ({ hub, depth: 0, parent: null }))];
}

export const placeTitle = title;
