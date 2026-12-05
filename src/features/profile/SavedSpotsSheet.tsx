import React from "react";
import { FlatList, View, useWindowDimensions, type ViewToken } from "react-native";

import type { AppLanguage, SpotWithMetrics } from "../../app/types";
import type { COPY } from "../../i18n/copy";
import { LIST_EMPTY_COPY } from "../../i18n/listEmptyCopy";
import { SHELL_COPY } from "../../i18n/shellCopy";
import { IconButton } from "../../ui/controls/IconButton";
import { EmptyState } from "../../ui/lists/EmptyState";
import { PostSkeleton } from "../../ui/lists/Skeleton";
import { Sheet, SheetHeader } from "../../ui/overlays/Sheet";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { createFeedVideoGate, spotIdsAroundViewport } from "../map/feed/feedVideoGate";
import type { GoBackContext } from "../map/navigation/useLayerBack";
import { FEED_ROW_AVATAR, FEED_ROW_GAP, FEED_ROW_PADDING_X, FeedSpotItem, type FeedSpotItemContext } from "../map/view/FeedSpotItem";

export type SavedSpotsContext = GoBackContext &
  Omit<FeedSpotItemContext, "columnWidth"> & {
    bottomUiInset: number;
    formatFeedTimestamp: (value: string) => string;
    language: AppLanguage;
    loadSavedSpots: () => void | Promise<void>;
    savedSpots: SpotWithMetrics[];
    savedSpotsLoading: boolean;
    savedSpotsOpen: boolean;
    setProfileOpen: (open: boolean) => void;
    setSavedSpotsOpen: (open: boolean) => void;
    t: (typeof COPY)[AppLanguage];
    topUiInset: number;
  };

const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 0 };
const LIST_END_ROOM = 28;
const keyExtractor = (item: SpotWithMetrics) => item.id;

function Divider() {
  const { colors } = useUiTheme();
  return <View style={{ height: 1, backgroundColor: colors.border }} />;
}

// webapp/src/features/profile/SavedSpotsSheet.tsx: your saved posts as feed
// rows, in the saved order (orderSavedSpots). A row that opens a post or a
// person leaves Saved and the profile under it, as on the web.
export function SavedSpotsSheet({ ctx }: { ctx: SavedSpotsContext }) {
  if (!ctx.savedSpotsOpen) return null;
  return <SavedSpotsList ctx={ctx} />;
}

function SavedSpotsList({ ctx }: { ctx: SavedSpotsContext }) {
  const { language, t } = ctx;
  const latest = React.useRef(ctx);
  React.useLayoutEffect(() => {
    latest.current = ctx;
  });
  const [videoGate] = React.useState(() => createFeedVideoGate(spotIdsAroundViewport(ctx.savedSpots, [0])));

  const { width } = useWindowDimensions();
  const columnWidth = width - FEED_ROW_PADDING_X * 2 - FEED_ROW_AVATAR - FEED_ROW_GAP;
  const { activeHubId, api, currentUserId, demo, featuredTopicRank, formatEventTag, formatExpiresAt, formatFeedDistance, fullScreenOpen, readOnlyGuest } = ctx;
  const rowCtx = React.useMemo<FeedSpotItemContext>(() => {
    const leave = () => {
      latest.current.setSavedSpotsOpen(false);
      latest.current.setProfileOpen(false);
    };
    return {
      activeHubId,
      api,
      closeTopicHub: () => latest.current.closeTopicHub(),
      columnWidth,
      currentUserId,
      demo,
      featuredTopicRank,
      formatEventTag,
      formatExpiresAt,
      formatFeedDistance,
      fullScreenOpen,
      language,
      openProfile: (userId) => {
        leave();
        void latest.current.openProfile(userId);
      },
      openSpotDetail: (spot) => {
        leave();
        latest.current.openSpotDetail(spot);
      },
      openTopicHub: (topic) => {
        leave();
        latest.current.openTopicHub(topic);
      },
      readOnlyGuest,
      shareSpot: (spot) => latest.current.shareSpot(spot),
      t,
      toggleLike: (spot) => latest.current.toggleLike(spot),
      toggleSave: (spot) => latest.current.toggleSave(spot),
    };
  }, [activeHubId, api, columnWidth, currentUserId, demo, featuredTopicRank, formatEventTag, formatExpiresAt, formatFeedDistance, fullScreenOpen, language, readOnlyGuest, t]);

  const onViewableItemsChanged = React.useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<SpotWithMetrics>[] }) => {
      const indexes = viewableItems.flatMap(({ index }) => (index === null ? [] : [index]));
      if (indexes.length) videoGate.setOpenIds(spotIdsAroundViewport(latest.current.savedSpots, indexes));
    },
    [videoGate],
  );

  const hasRows = ctx.savedSpots.length > 0;
  const empty = LIST_EMPTY_COPY[language];
  return (
    <Sheet label={t.savedSpots}>
      <View style={{ flex: 1, paddingTop: ctx.topUiInset }}>
        <SheetHeader nav={{ kind: "back", language, onPress: ctx.goBack }} title={t.savedSpots}>
          {hasRows ? (
            <IconButton
              icon="refresh"
              label={t.refreshSpots}
              loading={ctx.savedSpotsLoading}
              onPress={() => void ctx.loadSavedSpots()}
            />
          ) : null}
        </SheetHeader>
        <FlatList
          data={ctx.savedSpots}
          keyExtractor={keyExtractor}
          ItemSeparatorComponent={Divider}
          ListFooterComponent={hasRows ? Divider : null}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: ctx.bottomUiInset + LIST_END_ROOM }}
          ListEmptyComponent={
            ctx.savedSpotsLoading ? (
              <PostSkeleton label={SHELL_COPY[language].loading} />
            ) : (
              <EmptyState title={empty.savedEmpty} hint={empty.savedReminder} />
            )
          }
          renderItem={({ item }) => (
            <FeedSpotItem
              ctx={rowCtx}
              item={item}
              timestampLabel={ctx.formatFeedTimestamp(item.createdAt)}
              videoGate={videoGate}
            />
          )}
          viewabilityConfig={VIEWABILITY_CONFIG}
          onViewableItemsChanged={onViewableItemsChanged}
        />
      </View>
    </Sheet>
  );
}
