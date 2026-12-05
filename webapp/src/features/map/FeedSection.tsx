import React, { useCallback, useEffect, useRef } from "react";
import { mdiArrowLeft, mdiMapOutline, mdiRefresh } from "@mdi/js";

import { COUNTRY_PANEL_COPY } from "@shared/features/map/countryPanel";
import { SHELL_COPY } from "@shared/i18n/shellCopy";
import { topicFromHubId } from "@shared/lib/text";

import { IconButton, Spinner } from "../../ui/controls";
import { MdiIcon } from "../../ui/MdiIcon";
import { PostSkeleton } from "../../ui/PostSkeleton";
import { CardRowPlaceholder } from "./CardRowPlaceholder";
import { CityCards, CountryRows } from "./CountryFeed";
import { useCountryShown } from "@shared/features/map/countryView";
import { FeedCarousel } from "./FeedCarousel";
import { FeedEmpty } from "./FeedEmpty";
import { FeedProgress } from "./FeedProgress";
import { FeedSpotItem } from "./FeedSpotItem";
import { trackedSection } from "./trackedSection";
import { useStagedCount } from "./useStagedCount";
import { FeedEndNote } from "./FeedEndNote";
import { FeedStaleNote } from "./FeedStaleNote";
import { FeedCaption, FeedHandle, FeedSwitcher } from "./FeedSwitcher";
import { SpotGroupFeed } from "./SpotGroupFeed";
import { useFeedSheetDrag, useFeedSheetFrame, useFeedStopChange } from "./useFeedSheet";
import { useFeedRowMemory } from "./useFeedRowMemory";
import { useFeedRows } from "./useFeedRows";
import { useSpotHoverStore } from "./spotHover";
import { useListImpressions } from "./useListImpressions";
import { isMapSpinnerVisible } from "./loadingIndicators";
import type { MapCtx } from "./controller/useTrustPanelsWeb";

// Each row renders again only when its post or a value it shows changed.
const FeedRowItem = trackedSection(FeedSpotItem);

// Wide screens: the feed docked in the side panel. Phones: two states, the map
// with one row of post cards under it, and the list over the whole screen.
export function FeedSection({ ctx }: { ctx: MapCtx }) {
  const sheet = {
    motion: ctx.feedMotion,
    stops: ctx.feedSnapPoints,
    level: ctx.feedSheetLevel,
    onLevel: ctx.showFeedLevel,
  };
  const drag = useFeedSheetDrag(sheet);
  const stripDrag = useFeedSheetDrag(sheet, false);
  const changeStop = useFeedStopChange(sheet);
  const frameRef = useFeedSheetFrame({
    motion: ctx.feedMotion,
    stops: ctx.feedSnapPoints,
    height: ctx.feedHeight,
    wide: ctx.wide,
  });
  const { t, displayedSpots, loading, loadingMore, hasMoreSpots, loadSpots, wide } = ctx;
  const row = useFeedRowMemory(`${ctx.activeHubId}:${ctx.feedFollowingOnly}`, !!topicFromHubId(ctx.activeHubId));
  const contentRef = useRef<HTMLDivElement>(null);
  const rows = useFeedRows(displayedSpots, contentRef);
  const shownRows = useStagedCount(rows, null);
  const { restart } = row;
  const restartFeed = useCallback(() => {
    restart();
    contentRef.current?.scrollTo({ top: 0 });
  }, [restart]);

  // At the country level the panel lists cities, not posts.
  const countryShown = useCountryShown();
  const onScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      if (!hasMoreSpots || loadingMore || loading || countryShown) return;
      const target = event.currentTarget;
      const remaining = target.scrollHeight - target.clientHeight - target.scrollTop;
      if (remaining <= target.clientHeight * 0.5) void loadSpots(true);
    },
    [countryShown, hasMoreSpots, loadSpots, loading, loadingMore],
  );

  // Legal, sign-in and onboarding are modals over everything; the feed stays.
  const panelCoversFeed =
    ctx.composer ||
    !!ctx.selected ||
    !!ctx.replying ||
    ctx.settingsOpen ||
    ctx.profileOpen ||
    ctx.profileEditorOpen ||
    ctx.savedSpotsOpen ||
    ctx.notificationsOpen ||
    ctx.messagesOpen;
  const feedHidden = ctx.placing || (ctx.fullScreenOpen && !wide) || (wide && panelCoversFeed);
  const hover = useSpotHoverStore();
  // Rows hidden under a panel get no pointerleave, so drop their hover here.
  useEffect(() => {
    const current = hover?.get();
    if (feedHidden && current?.source === "feed") hover?.set(null);
  }, [feedHidden, hover]);

  const level = wide ? "full" : ctx.feedSheetLevel;
  const mapState = level === "peek";
  // A place's posts are a list, so going back to the map closes them.
  const { closeSpotGroup, spotGroup } = ctx;
  useEffect(() => {
    if (mapState && spotGroup) closeSpotGroup();
  }, [closeSpotGroup, mapState, spotGroup]);

  const listActive = !feedHidden && !mapState && !spotGroup && !countryShown;
  const displayedRef = useRef(displayedSpots);
  displayedRef.current = displayedSpots;
  const recordImpressionRef = useRef(ctx.recordSpotImpression);
  recordImpressionRef.current = ctx.recordSpotImpression;
  const onSeenSpot = useCallback((spotId: string) => {
    const spot = displayedRef.current.find((item) => item.id === spotId);
    if (spot) recordImpressionRef.current(spot);
  }, []);
  useListImpressions({ containerRef: contentRef, active: listActive, onSeen: onSeenSpot });

  if (ctx.placing) return null;
  // A post or panel over the feed leaves the feed in place under it, inert:
  // Back then shows it at once, with no 80 rows to build or lay out again.
  // The docked panel is also skipped by the browser (content-visibility keeps
  // its layout). Not on a phone: its card row measures cards when the hover
  // mark clears, and measuring hidden content forces a layout per card.
  const covered = (ctx.fullScreenOpen && !wide) || (wide && panelCoversFeed);

  const dragHandlers = wide ? {} : drag;
  const stripDragHandlers = wide ? {} : stripDrag;
  const topicOpen = !!topicFromHubId(ctx.activeHubId);
  const copy = SHELL_COPY[ctx.language];
  const empty = !displayedSpots.length;
  const country = countryShown && !spotGroup;

  return (
    <section
      ref={frameRef}
      className={`feed-frame${wide ? " docked" : ""}${mapState ? " map-state" : ""}`}
      style={{
        ...(wide ? null : { height: ctx.feedSnapPoints.full }),
        ...(covered && wide ? { contentVisibility: "hidden" } : null),
      }}
      aria-label={spotGroup?.name ?? (country ? COUNTRY_PANEL_COPY[ctx.language].title : ctx.feedHeaderTitle)}
      inert={covered || undefined}
    >
      <div className={`feed-sheet${level === "full" ? " full" : ""}`}>
        {!wide ? <FeedHandle ctx={ctx} mapState={mapState} dragHandlers={dragHandlers} onOpen={() => changeStop("full")} /> : null}
        {spotGroup && !mapState ? (
          <SpotGroupFeed ctx={ctx} group={spotGroup} dragHandlers={dragHandlers} active={!feedHidden} />
        ) : (
          <>
            {mapState ? (
              <>
                <FeedCaption
                  ctx={ctx}
                  onRestart={restartFeed}
                  dragHandlers={stripDragHandlers}
                  title={country ? COUNTRY_PANEL_COPY[ctx.language].title : undefined}
                />
                {country ? (
                  ctx.mapCities || ctx.mapCitiesFailed ? (
                    <CityCards ctx={ctx} dragHandlers={stripDragHandlers} />
                  ) : (
                    <CardRowPlaceholder label={COUNTRY_PANEL_COPY[ctx.language].loading} still={false} />
                  )
                ) : empty ? (
                  loading ? (
                    <CardRowPlaceholder label={copy.loading} still={isMapSpinnerVisible(ctx)} />
                  ) : (
                    <FeedEmpty ctx={ctx} />
                  )
                ) : (
                  <FeedCarousel key={row.key} ctx={ctx} row={row} dragHandlers={stripDragHandlers} active={!feedHidden} />
                )}
              </>
            ) : wide || topicOpen ? (
              <div className={`feed-header${topicOpen ? " spot-group-header" : ""}`}>
                {topicOpen ? (
                  <IconButton icon={mdiArrowLeft} size={22} label={t.back} onClick={ctx.closeTopicHub} />
                ) : null}
                <div className="feed-title-wrap" {...dragHandlers}>
                  <h2 className="feed-title">{country ? COUNTRY_PANEL_COPY[ctx.language].title : ctx.feedHeaderTitle}</h2>
                  {wide && ctx.feedStale && !country ? (
                    <FeedStaleNote ctx={ctx} className="feed-subtitle" />
                  ) : ctx.feedHeaderSubtitle && !country ? (
                    <div className="feed-subtitle">{ctx.feedHeaderSubtitle}</div>
                  ) : null}
                </div>
                {wide ? (
                  <IconButton
                    icon={mdiRefresh}
                    size={22}
                    label={t.refreshSpots}
                    loading={!country && loading && displayedSpots.length > 0}
                    onClick={() => (country ? ctx.refreshMapCities(true) : void loadSpots(false, true))}
                  />
                ) : null}
                <FeedProgress active={ctx.feedRefreshing} />
              </div>
            ) : (
              <div className="feed-list-top" {...stripDragHandlers}>
                <div className="feed-list-top-row">
                  {ctx.activeFeedArea && !country && !ctx.feedStale ? (
                    <span className="feed-area-note">{copy.feedAreaTitle}</span>
                  ) : null}
                </div>
                {country ? (
                  <h2 className="feed-list-title">{COUNTRY_PANEL_COPY[ctx.language].title}</h2>
                ) : (
                  <FeedSwitcher ctx={ctx} onRestart={restartFeed} />
                )}
                <FeedProgress active={ctx.feedRefreshing} />
              </div>
            )}
            {mapState && !wide ? (
              <FeedListPreview ctx={ctx} country={country} />
            ) : (
              <div className="feed-content" ref={contentRef} onScroll={onScroll}>
                {country ? <CountryRows ctx={ctx} /> : null}
                {(country ? [] : rows.slice(0, shownRows)).map((row) => (
                  <div key={row.id} className="feed-row" data-row-id={row.id} inert={row.phase === "leaving"}>
                    <FeedRowItem ctx={ctx} item={row.item} />
                    <hr className="feed-divider" />
                  </div>
                ))}
                {empty && !country ? (
                  loading ? (
                    isMapSpinnerVisible(ctx) ? null : <PostSkeleton label={copy.loading} />
                  ) : mapState ? null : (
                    <FeedEmpty ctx={ctx} />
                  )
                ) : null}
                <div className="feed-list-footer">
                  {loadingMore ? <Spinner /> : !hasMoreSpots && !empty && !country ? <FeedEndNote ctx={ctx} /> : null}
                </div>
              </div>
            )}
          </>
        )}
        {!wide && !mapState ? (
          <button type="button" className="feed-map-button" onClick={() => changeStop("peek")}>
            <MdiIcon path={mdiMapOutline} size={18} />
            {copy.showMap}
          </button>
        ) : null}
      </div>
    </section>
  );
}

// The map state keeps the top of the list under the cards, out of sight, so a
// drag up shows it at once without rendering the list mid-gesture. Its rows
// are tracked: each renders again only when its post or a value it shows
// changed. The country level's few city rows render as they are.
const PREVIEW_ROWS = 5;

type PreviewProps = { ctx: MapCtx; country: boolean };

function FeedListPreview({ ctx, country }: PreviewProps) {
  return (
    <div className="feed-content" inert>
      {country ? <CountryRows ctx={ctx} /> : null}
      {(country ? [] : ctx.displayedSpots.slice(0, PREVIEW_ROWS)).map((item) => (
        <div key={item.id} className="feed-row">
          <FeedRowItem ctx={ctx} item={item} />
          <hr className="feed-divider" />
        </div>
      ))}
    </div>
  );
}
