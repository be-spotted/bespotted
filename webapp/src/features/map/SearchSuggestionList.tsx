import {
  mdiAccount,
  mdiMessageTextOutline,
  mdiMapMarkerOutline,
  mdiPound,
} from "@mdi/js";

import type { SearchSuggestion } from "@shared/app/types";
import { MAP_COPY } from "@shared/features/map/mapCopy";
import { SEARCH_COPY } from "@shared/i18n/searchCopy";

import { MdiIcon } from "../../ui/MdiIcon";
import { ProfileAvatar } from "../../ui/Avatar";
import { Spinner } from "../../ui/controls";
import { mediaUrlFor } from "../../lib/media";
import type { MapCtx } from "./controller/useTrustPanelsWeb";
import type { SuggestionView } from "@shared/features/map/search/searchSuggestionView";

const KIND_ICON: Record<SearchSuggestion["kind"], string> = {
  profile: mdiAccount,
  // One pin for every place: the count line says which of them hold posts.
  hub: mdiMapMarkerOutline,
  // A post is the post glyph, never a pin: a pin is a place.
  spot: mdiMessageTextOutline,
  place: mdiMapMarkerOutline,
  topic: mdiPound,
};

const KIND_LABEL = {
  profile: "profileSuggestion",
  hub: "hubSuggestion",
  spot: "spotSuggestion",
  place: "placeSuggestion",
  topic: "topicSuggestion",
} as const satisfies Record<SearchSuggestion["kind"], keyof MapCtx["t"]>;

// The dropdown under the search pill: the rows of `view`, a loading row after
// them and the empty text only once the query has its answer. A guest finds
// people through the public route; against a backend without it, "@name"
// says why there are no people instead of "nothing found".
export function SearchSuggestionList({
  ctx,
  view,
  highlight,
  query,
  onSelect,
}: {
  ctx: MapCtx;
  view: SuggestionView;
  highlight: number;
  query: string;
  onSelect: (item: SearchSuggestion) => void;
}) {
  const { t } = ctx;
  const copy = SEARCH_COPY[ctx.language];
  const guestPeople = ctx.peopleSearchUnavailable && query.startsWith("@") && !view.showLoading && !view.stale;
  return (
    <div className="search-suggestion-panel">
      <div
        className="search-suggestion-scroll"
        id="search-suggestions"
        role="listbox"
        aria-busy={view.stale || view.showLoading}
      >
        {view.items.map((item, index) => (
          <button
            key={`${item.kind}-${item.id}-${index}`}
            id={`search-option-${index}`}
            type="button"
            role="option"
            aria-selected={index === highlight}
            className={`search-suggestion-item kind-${item.kind}${index === highlight ? " highlighted" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onSelect(item)}
          >
            <span className="search-suggestion-icon" aria-hidden="true">
              {item.kind === "profile" ? (
                <ProfileAvatar avatarUri={mediaUrlFor(item.avatarUrl)} name={item.title} size={36} />
              ) : (
                <MdiIcon path={KIND_ICON[item.kind]} size={20} />
              )}
            </span>
            <span className="search-suggestion-text">
              <span className="search-suggestion-title one-line">{item.title}</span>
              {item.subtitle ? (
                <span className="search-suggestion-subtitle one-line">{item.subtitle}</span>
              ) : null}
            </span>
            <span className="md-label-small muted search-suggestion-kind">
              {t[KIND_LABEL[item.kind]]}
            </span>
          </button>
        ))}
        {view.showLoading ? (
          <div className="search-suggestion-loading" role="status">
            <Spinner size={18} />
            <span className="md-body-small">{t.searchingPlaces}</span>
          </div>
        ) : null}
        {guestPeople ? (
          <div className="search-suggestion-empty">{copy.peopleNeedAccount}</div>
        ) : ctx.placeSearchFailed && !view.showLoading && !view.stale ? (
          <div className="search-suggestion-empty">{MAP_COPY[ctx.language].placeSearchFailed}</div>
        ) : view.showEmpty ? (
          <div className="search-suggestion-empty">{copy.nothingFound(query)}</div>
        ) : null}
      </div>
    </div>
  );
}
