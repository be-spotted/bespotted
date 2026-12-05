import { mdiCrosshairs, mdiCrosshairsGps, mdiNavigation, mdiPlus } from "@mdi/js";

import { useLocateAway } from "@shared/features/map/location/locateArrowStore";

import { MdiIcon } from "../../ui/MdiIcon";
import { Spinner } from "../../ui/controls";
import { closePanels } from "../shell/NavRail";
import { isMapSpinnerVisible } from "./loadingIndicators";
import type { MapCtx } from "./controller/useTrustPanelsWeb";
import { FeedStaleNote } from "./FeedStaleNote";
import { useLocateArrowRef } from "./useLocateArrow";

// Phones in the map state stack locate and add on the edge of the post cards.
// Over the list only the add button stays, in the corner.
export function MapStatusSection({ ctx }: { ctx: MapCtx }) {
  // While locating the crosshair keeps its pulse.
  const away = useLocateAway() && !ctx.locating;
  const arrowRef = useLocateArrowRef();
  const covered =
    ctx.placing ||
    (!ctx.wide &&
      (ctx.fullScreenOpen ||
        ctx.searchFullscreenOpen ||
        ctx.savedSpotsOpen ||
        ctx.profileEditorOpen));
  // On the wide layout a panel sits beside the map, so adding stays one click
  // away with Settings, a post or a profile open; the click closes the panel.
  // A guest cannot post, so a guest has no add button at all.
  const showAdd = !covered && !ctx.readOnlyGuest && (ctx.wide ? !ctx.composer : !ctx.fullScreenOpen);
  const riding = !ctx.wide && ctx.feedHeight <= ctx.feedSnapPoints.peek + 1;
  const showLocate = !covered && (ctx.wide || riding);
  const addButton = showAdd ? (
    <button
      type="button"
      className={`map-primary-fab${ctx.wide || riding ? "" : " map-add-fab"}`}
      aria-label={ctx.t.newSpot}
      title={ctx.t.newSpot}
      onClick={() => {
        if (ctx.wide) closePanels(ctx);
        ctx.startPlacing();
      }}
    >
      <MdiIcon path={mdiPlus} size={30} />
    </button>
  ) : null;
  return (
    <>
      {!ctx.wide && !covered && !ctx.fullScreenOpen ? <FeedStaleNote ctx={ctx} className="feed-stale-floating" short /> : null}
      {isMapSpinnerVisible(ctx) ? (
        <div className="loading-map">
          <Spinner label={ctx.t.refreshSpots} />
        </div>
      ) : null}
      {ctx.wide || riding ? null : addButton}
      {showLocate || (ctx.wide && showAdd) ? (
        <div
          ref={ctx.wide ? undefined : ctx.feedMotion.attachRider}
          className="map-fab-stack"
          style={ctx.wide ? undefined : { bottom: ctx.feedSnapPoints.peek + 12 }}
        >
          {ctx.wide ? addButton : null}
          {showLocate ? (
            <button
              type="button"
              ref={arrowRef}
              className={`map-round-fab locate-fab${away ? " is-away" : ctx.locationCentered ? " is-centered" : ""}`}
              aria-label={ctx.t.locateOnMap}
              aria-busy={ctx.locating}
              title={ctx.t.locateOnMap}
              onClick={() => void ctx.locate(true)}
            >
              <MdiIcon path={away ? mdiNavigation : ctx.locationCentered ? mdiCrosshairsGps : mdiCrosshairs} size={26} />
            </button>
          ) : null}
          {riding ? addButton : null}
        </div>
      ) : null}
    </>
  );
}
