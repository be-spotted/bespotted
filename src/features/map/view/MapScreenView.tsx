import React, { useDeferredValue, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import { toastAnchor } from "../../../ui/overlays/toastAnchor";
import { sheetGrowMotion } from "../../../ui/tokens/sheetGrowMotion";
import { SearchOutsideTouch } from "../search/SearchOutsideTouch";
import { MapLayerSection } from "./MapLayerSection";
import { SearchSection } from "./SearchSection";
import { ShellTopBar } from "./ShellTopBar";
import { FeedSection } from "./FeedSection";
import { MapStatusSection } from "./MapStatusSection";
import { PortalHost } from "./PortalHost";
import { FEED_SECTION_FIELDS, MAP_LAYER_FIELDS, MAP_STATUS_FIELDS, SEARCH_FIELDS, TOP_BAR_FIELDS } from "./sectionFields";
import { useSectionContext } from "./useSectionContext";

type SectionContext<Section extends (props: { ctx: never }) => unknown> = Parameters<Section>[0]["ctx"];

export type MapScreenViewContext = SectionContext<typeof MapLayerSection> &
  SectionContext<typeof SearchSection> &
  SectionContext<typeof ShellTopBar> &
  SectionContext<typeof FeedSection> &
  SectionContext<typeof MapStatusSection> &
  SectionContext<typeof PortalHost>;

// The list covers the whole map, so the map keeps its map state under it. A
// snap then changes nothing on the map: no place name fades, no pin filter is
// set and the marked pin stays, all of which cost a long frame at every snap.
const mapState = (ctx: MapScreenViewContext): Partial<SectionContext<typeof MapLayerSection>> => ({
  feedSheetLevel: "peek",
  feedSheetHeight: ctx.feedStops.peek,
});

const MapLayer = React.memo(MapLayerSection);
// Ages and times on the rows and cards have minute resolution: a new minute
// draws the feed again, as any render of the screen would.
const Feed = React.memo(function Feed({ ctx }: { ctx: SectionContext<typeof FeedSection>; minute: number }) {
  return <FeedSection ctx={ctx} />;
});
const MapStatus = React.memo(MapStatusSection);
const TopBar = React.memo(ShellTopBar);
const Search = React.memo(SearchSection);

export function MapScreenView({ ctx }: { ctx: MapScreenViewContext }) {
  // An open post covers the whole map, its feed and its buttons: none of them
  // render when it opens or closes, they take what changed once it is gone.
  const postOpen = !!ctx.selected;
  const mapCtx = useSectionContext<SectionContext<typeof MapLayerSection>>(ctx, MAP_LAYER_FIELDS, { frozen: postOpen, overrides: mapState(ctx) });
  // The map's markers follow in a later, interruptible render, so a tap that
  // changes the feed or the card in view shows on the cards first.
  const laterMapCtx = useDeferredValue(mapCtx);
  // While a pin is placed the feed is kept as it was, hidden once the composer
  // has grown over it: nothing is built again when the composer closes.
  const feedCtx = useSectionContext<SectionContext<typeof FeedSection>>(ctx, FEED_SECTION_FIELDS, { frozen: postOpen || ctx.placing });
  const feedHidden = useHiddenAfterGrow(ctx.placing);
  const statusCtx = useSectionContext<SectionContext<typeof MapStatusSection>>(ctx, MAP_STATUS_FIELDS, { frozen: postOpen });
  const topBarCtx = useSectionContext<SectionContext<typeof ShellTopBar>>(ctx, TOP_BAR_FIELDS);
  const searchCtx = useSectionContext<SectionContext<typeof SearchSection>>(ctx, SEARCH_FIELDS);
  // Under the whole list nothing of the map shows: it is not drawn at all.
  // While a pin is placed there is no list.
  const { feedShown, placing } = ctx;
  const listTop = ctx.feedStops.full;
  const mapShown = useAnimatedStyle(() => ({ opacity: !placing && feedShown.value >= listTop ? 0 : 1 }), [listTop, placing]);
  const cardsTop = ctx.feedStops.peek;
  const toastOverCards = !placing && ctx.feedSheetLevel === "peek" && !ctx.fullScreenOpen;
  useEffect(() => {
    toastAnchor.set(placing ? { kind: "composer" } : toastOverCards ? { kind: "cards", cardsTop } : { kind: "list" });
  }, [cardsTop, placing, toastOverCards]);
  const minute = Math.floor(Date.now() / 60_000);
  return (
    <SearchOutsideTouch style={styles.root}>
      <Animated.View
        collapsable={false}
        importantForAccessibility={ctx.feedSheetLevel === "peek" && !postOpen ? "auto" : "no-hide-descendants"}
        style={[StyleSheet.absoluteFill, mapShown]}
      >
        <MapLayer ctx={laterMapCtx} />
      </Animated.View>
      <View pointerEvents="box-none" importantForAccessibility={postOpen ? "no-hide-descendants" : "auto"} style={StyleSheet.absoluteFill}>
        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, feedHidden && styles.hidden]}>
          <Feed ctx={feedCtx} minute={minute} />
        </View>
        <MapStatus ctx={statusCtx} />
      </View>
      <TopBar ctx={topBarCtx} />
      <Search ctx={searchCtx} />
      <PortalHost ctx={ctx} />
    </SearchOutsideTouch>
  );
}

function useHiddenAfterGrow(covered: boolean) {
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    setGrown(false);
    if (!covered) return;
    const timer = setTimeout(() => setGrown(true), sheetGrowMotion.ms);
    return () => clearTimeout(timer);
  }, [covered]);
  return covered && grown;
}

const styles = StyleSheet.create({ root: { flex: 1 }, hidden: { display: "none" } });
