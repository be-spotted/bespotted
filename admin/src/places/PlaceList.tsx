import type { PlaceHubOverride } from "@shared/features/map/placeHubs";

import { COPY } from "../copy";
import { formatNumber } from "../format";
import { Badge, type BadgeTone } from "../ui/Badge";
import type { HubKind } from "./hubRules";
import { orderPlaces, placeTitle } from "./placeOrder";

export const KIND_LABELS: Record<HubKind, string> = {
  custom: COPY.placesKindCustom,
  rename: COPY.placesKindRename,
  hidden: COPY.placesKindHidden,
};

const KIND_TONE: Record<HubKind, BadgeTone> = { custom: "accent", rename: "outline", hidden: "neutral" };

type Props = { hubs: readonly PlaceHubOverride[]; onSelect: (id: string) => void };

export function PlaceList({ hubs, onSelect }: Props) {
  return (
    <ul className="place-list" aria-label={COPY.placesListLabel}>
      {orderPlaces(hubs).map(({ hub, depth, parent }) => (
        <li key={hub.id}>
          <button
            type="button"
            className="place-row"
            style={{ paddingLeft: `${12 + Math.min(depth, 4) * 18}px` }}
            onClick={() => onSelect(hub.id)}
          >
            <span className="place-row-main">
              <span className={hub.kind === "hidden" ? "place-name is-hidden" : "place-name"}>{placeTitle(hub)}</span>
              <Badge tone={KIND_TONE[hub.kind]}>{KIND_LABELS[hub.kind]}</Badge>
            </span>
            <span className="place-row-meta small muted">
              {hub.radiusMeters != null ? <span className="num">{formatNumber(hub.radiusMeters)} m</span> : null}
              {parent ? <span>{COPY.placesInside}: {placeTitle(parent)}</span> : null}
              {hub.kind === "rename" && hub.sourceName ? <span>{COPY.placesWasNamed}: {hub.sourceName}</span> : null}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
