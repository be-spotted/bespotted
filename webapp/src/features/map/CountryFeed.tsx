import { useEffect, useMemo, useRef, useState } from "react";
import type { HTMLAttributes } from "react";
import { mdiCity } from "@mdi/js";

import { COUNTRY_PANEL_COPY, citiesInOrder, cityCountsLine } from "@shared/features/map/countryPanel";
import type { SpotCity } from "@shared/lib/api/types";
import { INITIAL_CENTER } from "@shared/lib/configConstants";

import { EmptyState } from "../../ui/EmptyState";
import { IconAvatar } from "../../ui/IconAvatar";
import { ListRow } from "../../ui/ListRow";
import { RowSkeleton } from "../../ui/RowSkeleton";
import { MAP_COPY } from "@shared/features/map/mapCopy";
import { countryView, useIsHighlightedCity } from "@shared/features/map/countryView";
import type { MapCtx } from "./controller/useTrustPanelsWeb";

type CountryCtx = Pick<
  MapCtx,
  | "mapCities"
  | "mapCitiesFailed"
  | "refreshMapCities"
  | "openCountryCity"
  | "sharedPosition"
  | "language"
  | "formatFeedTimestamp"
>;

// The person's own city first, then the nearest; the launch city without a
// position.
const useOrderedCities = (ctx: CountryCtx) => {
  const { mapCities, sharedPosition } = ctx;
  return useMemo(
    () => (mapCities ? citiesInOrder(mapCities.cities, sharedPosition ?? INITIAL_CENTER) : null),
    [mapCities, sharedPosition],
  );
};

const teaserOf = (city: SpotCity, ctx: CountryCtx) => {
  const { newest } = city;
  if (!newest) return undefined;
  const text = newest.excerpt || COUNTRY_PANEL_COPY[ctx.language].noText;
  return `${ctx.formatFeedTimestamp(newest.createdAt)} · ${text}`;
};

function CityRow({ city, ctx }: { city: SpotCity; ctx: CountryCtx }) {
  const highlighted = useIsHighlightedCity(city.name);
  const copy = COUNTRY_PANEL_COPY[ctx.language];
  return (
    <div
      className={`country-row${highlighted ? " is-highlighted" : ""}`}
      onPointerEnter={() => countryView.setHighlighted(city.name)}
      onPointerLeave={() => {
        if (countryView.get().highlighted === city.name) countryView.setHighlighted(null);
      }}
    >
      <ListRow
        leading={<IconAvatar icon={mdiCity} size={40} />}
        title={city.name}
        subtitle={cityCountsLine(city, ctx.language)}
        detail={teaserOf(city, ctx)}
        openLabel={copy.openCity(city.name)}
        onOpen={() => ctx.openCountryCity(city)}
      />
    </div>
  );
}

// The feed panel at the country level: one row per city with live posts.
export function CountryRows({ ctx }: { ctx: CountryCtx }) {
  const cities = useOrderedCities(ctx);
  const copy = COUNTRY_PANEL_COPY[ctx.language];
  if (!cities) {
    return ctx.mapCitiesFailed ? (
      <EmptyState
        className="feed-empty"
        error
        title={MAP_COPY[ctx.language].feedLoadFailed}
        action={{ label: MAP_COPY[ctx.language].feedRetry, onClick: () => ctx.refreshMapCities(true) }}
      />
    ) : (
      <RowSkeleton label={copy.loading} shape="row" rows={6} />
    );
  }
  if (!cities.length) return <EmptyState className="feed-empty" title={copy.emptyTitle} hint={copy.emptyHint} />;
  return (
    <div className="country-rows">
      {cities.map((city) => (
        <CityRow key={city.name} city={city} ctx={ctx} />
      ))}
    </div>
  );
}

const nearestCard = (list: HTMLElement) => {
  const left = list.getBoundingClientRect().left + Number.parseFloat(getComputedStyle(list).scrollPaddingInlineStart || "0");
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  Array.from(list.children).forEach((card, index) => {
    const distance = Math.abs(card.getBoundingClientRect().left - left);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
};

// Phone map state at the country level: one card per city in the row under
// the map. The card in view lights its square up and the camera stays on the
// whole country; a tap zooms into the city.
export function CityCards({ ctx, dragHandlers }: { ctx: CountryCtx; dragHandlers: HTMLAttributes<HTMLDivElement> }) {
  const cities = useOrderedCities(ctx);
  const listRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(0);
  const frame = useRef(0);
  const name = cities?.[inView]?.name ?? null;
  useEffect(() => {
    countryView.setHighlighted(name);
  }, [name]);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      countryView.setHighlighted(null);
    },
    [],
  );
  if (!cities?.length) return null;
  const copy = COUNTRY_PANEL_COPY[ctx.language];
  return (
    <div
      className="feed-cards city-cards"
      ref={listRef}
      onScroll={() => {
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => {
          if (listRef.current) setInView(nearestCard(listRef.current));
        });
      }}
      {...dragHandlers}
    >
      {cities.map((city, index) => (
        <div key={city.name} className={`feed-card${index === inView ? " in-view" : ""}`}>
          <button
            type="button"
            className="feed-card-open"
            aria-label={copy.openCity(city.name)}
            onClick={() => ctx.openCountryCity(city)}
          >
            <IconAvatar icon={mdiCity} size={36} />
            <span className="feed-card-body">
              <span className="feed-card-meta">
                <span className="feed-card-author">{city.name}</span>
              </span>
              <span className="feed-card-status city-card-counts">
                <span>{cityCountsLine(city, ctx.language)}</span>
              </span>
              <span className="feed-card-text">{teaserOf(city, ctx) ?? ""}</span>
            </span>
          </button>
        </div>
      ))}
    </div>
  );
}
