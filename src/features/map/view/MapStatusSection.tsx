import React from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";

import type { AppLanguage, AppThemeMode, FeedSheetLevel } from "../../../app/types";
import { Spinner } from "../../../ui/controls/Spinner";
import type { LoadSpots } from "../feed/feedLoad";
import type { LocationStatus } from "../location/locationLogic";
import { mapIsLight } from "../mapStyleFallback";
import { resolveMapThemeTone } from "../mapTheme";
import { mapLabelLook } from "./mapLabelLook";
import { MapFabs } from "./MapFabs";
import { MapStaleNote } from "./MapStaleNote";
import { postCover } from "../postDetail/postCover";

export type MapStatusContext = {
  bottomUiInset: number;
  dark: boolean;
  // The last refresh failed and an older list shows; feedLoadFailed means
  // nothing shows at all (the empty state says so instead).
  feedLoadFailed: boolean;
  feedOffline: boolean;
  feedStale: boolean;
  loadSpots: LoadSpots;
  mapStyle: Parameters<typeof mapIsLight>[0] | null;
  selectedMapProvider: { dark: boolean };
  themeMode: AppThemeMode;
  topUiInset?: number;
  userPosition: [number, number] | null;
  feedShown: SharedValue<number>;
  feedSheetLevel: FeedSheetLevel;
  feedStops: Record<FeedSheetLevel, number>;
  fullScreenOpen: boolean;
  searchFullscreenOpen: boolean;
  loading: boolean;
  locate: () => void | Promise<void>;
  language: AppLanguage;
  locationStatus: LocationStatus;
  placing: boolean;
  readOnlyGuest: boolean;
  // Nothing in the list yet: the map shows its spinner while it loads.
  noSpots: boolean;
  startPlacing: () => void;
  t: {
    locateOnMap: string;
    newSpot: string;
  };
};

// The map's spinner while the first posts load, the stale-list note, and the
// locate and "+" buttons (webapp MapStatusSection.tsx). The screen does not
// render this under an open post: it hides on the UI thread as the post grows
// (postCover). The buttons stay mounted under a cover, so Back builds none.
export function MapStatusSection({ ctx }: { ctx: MapStatusContext }) {
  const covered = ctx.placing || ctx.fullScreenOpen || ctx.searchFullscreenOpen;
  const underPost = useAnimatedStyle(() => ({ opacity: postCover.value ? 0 : 1 }));
  const lightMap = !!ctx.mapStyle && mapIsLight(ctx.mapStyle, ctx.selectedMapProvider, resolveMapThemeTone(ctx.themeMode, ctx.dark));
  const aboveSheet = ctx.feedSheetLevel === "peek";

  return (
    <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, underPost]}>
      {ctx.feedStale && !ctx.feedLoadFailed && !covered ? (
        <MapStaleNote
          language={ctx.language}
          offline={ctx.feedOffline}
          look={mapLabelLook(lightMap)}
          overList={!aboveSheet}
          topInset={ctx.topUiInset ?? 0}
          onRetry={() => void ctx.loadSpots(false, true)}
        />
      ) : null}
      {/* One loader: over the list its skeleton shows (webapp loadingIndicators.ts). */}
      {ctx.loading && ctx.noSpots && !ctx.fullScreenOpen && aboveSheet && (
        <View pointerEvents="none" style={styles.loadingMap}>
          <Spinner />
        </View>
      )}
      <MapFabs
        hidden={covered}
        aboveSheet={aboveSheet}
        bottomUiInset={ctx.bottomUiInset}
        canAdd={!ctx.readOnlyGuest}
        feedShown={ctx.feedShown}
        language={ctx.language}
        locate={ctx.locate}
        locating={ctx.locationStatus === "locating"}
        peek={ctx.feedStops.peek}
        startPlacing={ctx.startPlacing}
        t={ctx.t}
        userPosition={ctx.userPosition}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  loadingMap: { position: "absolute", top: "50%", left: "50%", transform: [{ translateX: -12 }, { translateY: -12 }] },
});
