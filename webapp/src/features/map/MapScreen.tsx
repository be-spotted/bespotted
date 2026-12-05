import { useMapState, type MapScreenProps } from "./controller/useMapState";
import { useCoreController } from "./controller/useCoreController";
import { useFeedController } from "./controller/useFeedController";
import { useLiveSpots } from "./controller/useLiveSpots";
import { useSignedMediaRefresh } from "./controller/useSignedMediaRefresh";
import { useLocationController } from "./controller/useLocationController";
import { useMapPlaceChoice } from "./controller/useMapPlaceChoice";
import { useFeedHubs } from "@shared/features/map/feed/useFeedHubs";
import { useProfilePanelsWeb } from "./controller/useProfilePanelsWeb";
import { useNotificationsController } from "./controller/useNotificationsController";
import { useSearchController } from "./controller/useSearchController";
import { useProfileController } from "./controller/useProfileController";
import { useAccountController } from "./controller/useAccountController";
import { useSpotActionsController } from "./controller/useSpotActionsController";
import { useRepliesController } from "./controller/useRepliesController";
import { useMessagesController } from "./controller/useMessagesController";
import { useComposerController } from "./controller/useComposerController";
import { useComposerStops } from "./controller/useComposerStops";
import { useComposerOption } from "./controller/useComposerOption";
import { useFormatters } from "./controller/useFormatters";
import { useTrustPanelsWeb, type MapCtx } from "./controller/useTrustPanelsWeb";
import { useEscapeChain } from "./controller/useEscapeChain";
import { useSpotGroupPanel } from "@shared/features/map/feed/useSpotGroupPanel";
import { useMapSpotMetrics } from "@shared/features/map/feed/useMapSpotStore";
import { useCalmFeed } from "@shared/features/map/feed/useCalmFeed";
import { useMapSpotCards } from "@shared/features/map/feed/useMapSpotCards";
import { useMapCities } from "@shared/features/map/feed/useMapCities";
import { useCountryCity } from "./controller/useCountryCity";
import { usePanelExclusivity } from "./controller/usePanelExclusivity";
import { usePlaceHubOverrides } from "@shared/features/map/usePlaceHubOverrides";
import { useSearchSelection } from "./controller/useSearchSelection";
import { useDraftHubPlace } from "./controller/useDraftHubPlace";
import { usePanelHistory } from "./controller/usePanelHistory";
import { useBackStack, type BackNav } from "./controller/useBackStack";
import { useSearchReturn } from "./controller/useSearchReturn";
import { useShowOnMap, type ShowOnMap } from "./controller/useShowOnMap";
import { useFeedScrollMemory } from "./controller/useFeedScrollMemory";
import { useKeyboardShortcuts } from "../shell/useKeyboardShortcuts";
import { useUnreadBadge } from "../notifications/useUnreadBadge";
import { MapScreenView } from "./MapScreenView";
import { useFeedFirstPaint } from "./useFeedFirstPaint";

const NO_SPOTS: MapCtx["displayedSpots"] = [];

// Same composition as the RN MapScreen: one state hub plus controllers that
// each add behaviour, in the order the RN controllers run.
export function MapScreen(props: MapScreenProps) {
  const s = useMapState(props);
  const c1 = { ...s, ...useCoreController(s) };
  const feed = { ...c1, ...useFeedController(c1), ...useLocationController(c1) };
  const c2 = { ...feed, ...useMapPlaceChoice(feed) };
  useLiveSpots(c2);
  useSignedMediaRefresh(c2);
  const hubs = { ...c2, ...useFeedHubs({ ...c2, feedPosition: c2.activeFeedArea?.center ?? null }) };
  const metrics = { ...hubs, ...useMapSpotMetrics(hubs) };
  const cards = { ...metrics, ...useMapSpotCards(metrics) };
  const cities = { ...cards, ...useMapCities(cards) };
  const country = { ...cities, ...useCountryCity(cities) };
  const c4 = { ...country, ...useCalmFeed(country) };
  const c5 = { ...c4, ...useProfilePanelsWeb(c4) };
  const c6 = { ...c5, ...useNotificationsController(c5) };
  const c7 = { ...c6, ...useSearchController(c6) };
  const c8 = { ...c7, ...useProfileController(c7) };
  c5.bindDisplayedProfile(c8.displayedProfile);
  const c9 = { ...c8, ...useAccountController(c8) };
  const c10 = { ...c9, ...useSpotActionsController(c9) };
  const replies = { ...c10, ...useRepliesController(c10) };
  const c11 = { ...replies, ...useMessagesController(replies) };
  const c12 = {
    ...c11,
    ...useComposerController(c11),
    ...useComposerStops(c11),
    ...useComposerOption(c11),
  };
  const c13 = { ...c12, ...useFormatters(c12) };
  const trust = useTrustPanelsWeb(c13);
  const c14 = { ...c13, ...trust, ...useSpotGroupPanel(c13) };
  const placeHubs = usePlaceHubOverrides(c14.api);
  const base: Omit<MapCtx, keyof BackNav | "searchListReturn" | keyof ShowOnMap> = {
    ...c14,
    ...placeHubs,
    ...useSearchSelection(c14),
    // An edited post names its place too, so the lookup runs for the whole composer.
    ...useDraftHubPlace({ ...c14, placing: c14.placing || c14.composer, placeHubOverrides: placeHubs.placeHubOverrides }),
  };
  const back = { ...base, ...useBackStack(base) };
  const searchReturn = { ...back, ...useSearchReturn(back) };
  const ctx: MapCtx = { ...searchReturn, ...useShowOnMap(searchReturn) };
  c12.bindShowOnMap(ctx.showSpotOnMap);
  usePanelExclusivity(ctx);
  useEscapeChain(ctx);
  usePanelHistory(ctx);
  useFeedScrollMemory(ctx);
  useKeyboardShortcuts(ctx);
  useUnreadBadge(ctx.readOnlyGuest ? 0 : ctx.unreadNotificationsCount + ctx.messagesBadge);
  const feedReady = useFeedFirstPaint({
    demo: ctx.demo,
    hubsLoading: ctx.hubsLoading,
    locationPending: ctx.locationPending,
    remoteHubsCount: ctx.remoteHubs.length,
  });
  return <MapScreenView ctx={feedReady ? ctx : { ...ctx, displayedSpots: NO_SPOTS, loading: true }} />;
}
