import React, { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";

import type { Spot, SpotWithMetrics } from "../../../app/types";
import { IconButton } from "../../../ui/controls/IconButton";
import { EmptyState } from "../../../ui/lists/EmptyState";
import { Tabs } from "../../../ui/lists/Tabs";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { space, type } from "../../../ui/tokens/webTokens";
import { isMapPoint } from "../feed/mapSpotStore";
import type { OpenSpotGroup } from "../feed/useSpotGroupPanel";
import { hubCountLine, hubMeetupsLine, postCountLabel } from "../spotPin";
import { SPOT_GROUP_COPY, SPOT_GROUP_SORTS, type SpotGroupSort } from "../spotGroups";
import { FeedList, type FeedListContext } from "./FeedList";

// Cards of posts known only by their points load in steps as the list is
// read, so a place with a thousand posts asks for only what is reached.
const PAGE = 30;
const HEADER_HEIGHT = 56;
const TOP_ROW_PADDING = 14;
// The search and account buttons (96) and the web's 20px clear of them.
const TOP_ACTIONS_ROOM = 96 + 20;

export type SpotGroupFeedContext = FeedListContext & {
  closeSpotGroup: () => void;
  loadMapSpotCards: (ids: string[]) => Promise<(Spot | null)[]>;
  setSpotGroupSort: (sort: SpotGroupSort) => void;
  spotGroup: OpenSpotGroup;
  spotGroupSort: SpotGroupSort;
  spotGroupSpots: SpotWithMetrics[];
};

// Rows of posts the map knows only by their points wait for their cards. While
// they load, the list stops at the first of them, so rows never jump; a card
// that cannot load is left out (webapp SpotGroupFeed.tsx).
function useGroupCards(loadMapSpotCards: SpotGroupFeedContext["loadMapSpotCards"], reached: SpotWithMetrics[]) {
  const missingKey = reached.filter(isMapPoint).map((spot) => spot.id).join(",");
  const [settledKey, setSettledKey] = useState("");
  useEffect(() => {
    if (!missingKey) return;
    let live = true;
    void loadMapSpotCards(missingKey.split(",")).finally(() => {
      if (live) setSettledKey(missingKey);
    });
    return () => {
      live = false;
    };
  }, [loadMapSpotCards, missingKey]);
  const loading = !!missingKey && settledKey !== missingKey;
  const firstPoint = reached.findIndex(isMapPoint);
  const rows = loading && firstPoint >= 0 ? reached.slice(0, firstPoint) : reached.filter((spot) => !isMapPoint(spot));
  return { loading, rows };
}

// A group without a name has its counts as the title.
const titleOf = (ctx: Pick<SpotGroupFeedContext, "language" | "spotGroup" | "spotGroupSpots">) => {
  const now = Date.now();
  const { spotGroup, spotGroupSpots, language } = ctx;
  if (spotGroup.name) return { title: spotGroup.name, subtitle: hubCountLine(spotGroupSpots, language, now) };
  return { title: postCountLabel(spotGroupSpots.length, language), subtitle: hubMeetupsLine(spotGroupSpots, language, now) };
};

function SpotGroupList({ ctx, width }: { ctx: SpotGroupFeedContext; width: number }) {
  const [shown, setShown] = useState(PAGE);
  const reached = useMemo(() => ctx.spotGroupSpots.slice(0, shown), [ctx.spotGroupSpots, shown]);
  const { loading, rows } = useGroupCards(ctx.loadMapSpotCards, reached);
  const more = shown < ctx.spotGroupSpots.length;
  const other = useMemo(
    () => ({
      spots: rows,
      loading,
      empty: <EmptyState title={SPOT_GROUP_COPY[ctx.language].empty} />,
      onEnd: more ? () => setShown((count) => count + PAGE) : undefined,
    }),
    [ctx.language, loading, more, rows],
  );
  return <FeedList ctx={ctx} width={width} other={other} />;
}

type SpotGroupHeaderProps = {
  ctx: Pick<SpotGroupFeedContext, "closeSpotGroup" | "language" | "spotGroup" | "spotGroupSpots">;
  // In the list's top row, beside the search and account buttons, as on the
  // web phone: the title keeps clear of them and the count line wraps.
  topRow?: boolean;
};

// Back, the place as title and its count line (webapp .spot-group-header).
export function SpotGroupHeader({ ctx, topRow = false }: SpotGroupHeaderProps) {
  const { colors } = useUiTheme();
  const copy = SPOT_GROUP_COPY[ctx.language];
  const { title, subtitle } = titleOf(ctx);
  return (
    <View
      style={{
        minHeight: topRow ? undefined : HEADER_HEIGHT,
        paddingTop: topRow ? TOP_ROW_PADDING : 0,
        paddingBottom: topRow ? space[1] : 0,
        flexDirection: "row",
        alignItems: "center",
        gap: space[2],
        paddingLeft: space[2],
        paddingRight: topRow ? TOP_ACTIONS_ROOM : space[3],
      }}
    >
      <IconButton icon="arrow-left" size={22} label={copy.back} onPress={ctx.closeSpotGroup} />
      <View style={{ flex: 1, minWidth: 0, minHeight: 44, justifyContent: "center" }}>
        <Text numberOfLines={1} style={[type.title, { color: colors.textPrimary }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={topRow ? undefined : 1} style={[type.caption, { color: colors.textSecondary }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

// A named place's own panel over the list: its posts, sort tabs, and Back as
// one layer (webapp SpotGroupFeed.tsx). The shell may draw the header in its
// top row instead (header false).
export function SpotGroupFeed({ ctx, width, header = true }: { ctx: SpotGroupFeedContext; width: number; header?: boolean }) {
  const copy = SPOT_GROUP_COPY[ctx.language];
  return (
    <View style={{ flex: 1 }}>
      {header ? <SpotGroupHeader ctx={ctx} /> : null}
      <Tabs
        tabs={SPOT_GROUP_SORTS.map((sort) => ({ key: sort, label: copy[sort] }))}
        current={ctx.spotGroupSort}
        label={copy.sortBy}
        onSelect={ctx.setSpotGroupSort}
      />
      <View style={{ flex: 1 }}>
        <SpotGroupList key={`${ctx.spotGroup.id}|${ctx.spotGroupSort}`} ctx={ctx} width={width} />
      </View>
    </View>
  );
}
