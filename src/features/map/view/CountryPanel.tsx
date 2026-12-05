import React, { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";

import type { AppLanguage } from "../../../app/types";
import type { SpotCity } from "../../../lib/api/types";
import { INITIAL_CENTER } from "../../../lib/configConstants";
import { IconAvatar } from "../../../ui/lists/Avatar";
import { EmptyState } from "../../../ui/lists/EmptyState";
import { ListRow } from "../../../ui/lists/ListRow";
import { RowSkeleton } from "../../../ui/lists/Skeleton";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { radius, space, type } from "../../../ui/tokens/webTokens";
import { COUNTRY_PANEL_COPY, citiesInOrder, cityCountsLine } from "../countryPanel";
import { countryView } from "../countryView";
import { cardIndexAt, cardRowLayout } from "../feed/cardRowLayout";
import { useShownMapCities } from "../feed/useMapCities";
import { MAP_COPY } from "../mapCopy";
import { CardRowPlaceholder } from "./FeedCard";
import type { MapCity } from "./levelPress";

const CITY_ICON = "city-variant-outline";
const IN_VIEW_TINT = 0.08;

export type CountryPanelContext = {
  formatFeedTimestamp: (value: string) => string;
  language: AppLanguage;
  refreshMapCities: (force?: boolean) => void;
  showCountryCity: (city: MapCity) => void;
  userPosition: [number, number] | null;
};

// The person's own city first, then the nearest; the launch city without a
// position (webapp CountryFeed.tsx).
const useOrderedCities = ({ userPosition }: CountryPanelContext) => {
  const { mapCities, mapCitiesFailed } = useShownMapCities();
  const cities = useMemo(() => (mapCities ? citiesInOrder(mapCities.cities, userPosition ?? INITIAL_CENTER) : null), [mapCities, userPosition]);
  return { cities, failed: mapCitiesFailed };
};

const teaserOf = (city: SpotCity, ctx: CountryPanelContext) => {
  const { newest } = city;
  if (!newest) return undefined;
  const text = newest.excerpt || COUNTRY_PANEL_COPY[ctx.language].noText;
  return `${ctx.formatFeedTimestamp(newest.createdAt)} · ${text}`;
};

// "Polska teraz" over the list: one row per city with live posts.
export function CountryRows({ ctx, bottomRoom }: { ctx: CountryPanelContext; bottomRoom: number }) {
  const { cities, failed } = useOrderedCities(ctx);
  const copy = COUNTRY_PANEL_COPY[ctx.language];
  if (!cities) {
    return failed ? (
      <EmptyState
        error
        title={MAP_COPY[ctx.language].feedLoadFailed}
        action={{ label: MAP_COPY[ctx.language].feedRetry, onPress: () => ctx.refreshMapCities(true) }}
      />
    ) : (
      <RowSkeleton label={copy.loading} shape="row" rows={6} />
    );
  }
  if (!cities.length) return <EmptyState title={copy.emptyTitle} hint={copy.emptyHint} />;
  return (
    <FlatList
      data={cities}
      keyExtractor={(city) => city.name}
      contentContainerStyle={{ paddingBottom: bottomRoom }}
      renderItem={({ item }) => (
        <ListRow
          leading={<IconAvatar icon={CITY_ICON} size={40} />}
          title={item.name}
          subtitle={cityCountsLine(item, ctx.language)}
          detail={teaserOf(item, ctx)}
          openLabel={copy.openCity(item.name)}
          onOpen={() => ctx.showCountryCity(item)}
        />
      )}
    />
  );
}

// The map state at the country level: one card per city under the map, in
// the rows' order and line order. The card in view lights its square; the
// camera stays on the whole country, and a tap flies into the city.
export function CityCards({ ctx, width, height }: { ctx: CountryPanelContext; width: number; height: number }) {
  const { colors } = useUiTheme();
  const { cities, failed } = useOrderedCities(ctx);
  const [inView, setInView] = useState(0);
  const layout = useMemo(() => cardRowLayout(width, cities?.length ?? 0), [cities?.length, width]);
  const name = cities?.[inView]?.name ?? null;
  useEffect(() => {
    countryView.setHighlighted(name);
  }, [name]);
  useEffect(() => () => countryView.setHighlighted(null), []);
  if (!cities && !failed) {
    return <CardRowPlaceholder label={COUNTRY_PANEL_COPY[ctx.language].loading} cardWidth={cardRowLayout(width, 2).cardWidth} height={height} />;
  }
  if (!cities?.length) return null;
  const copy = COUNTRY_PANEL_COPY[ctx.language];
  const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) =>
    setInView(cardIndexAt(layout.offsets, event.nativeEvent.contentOffset.x));
  return (
    <FlatList
      horizontal
      data={cities}
      keyExtractor={(city) => city.name}
      showsHorizontalScrollIndicator={false}
      snapToOffsets={layout.offsets}
      decelerationRate="fast"
      onMomentumScrollEnd={settle}
      onScrollEndDrag={settle}
      contentContainerStyle={{ paddingHorizontal: space[4], gap: space[2] }}
      renderItem={({ item, index }) => {
        const active = index === inView;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.openCity(item.name)}
            onPress={() => ctx.showCountryCity(item)}
            style={[
              styles.card,
              {
                width: layout.cardWidth,
                height,
                borderColor: active ? colors.accent : colors.border,
                backgroundColor: colors.surfaceRaised,
              },
            ]}
          >
            {active ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.accent, opacity: IN_VIEW_TINT }]} /> : null}
            <IconAvatar icon={CITY_ICON} size={36} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text numberOfLines={1} style={[type.label, { fontSize: 14, color: colors.textPrimary }]}>
                {item.name}
              </Text>
              <Text numberOfLines={1} style={[type.caption, { color: colors.textSecondary }]}>
                {cityCountsLine(item, ctx.language)}
              </Text>
              <Text numberOfLines={2} style={[type.body, { color: colors.textPrimary }]}>
                {teaserOf(item, ctx) ?? ""}
              </Text>
            </View>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: space[3],
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: "hidden",
  },
});
