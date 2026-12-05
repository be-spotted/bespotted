import { mdiCrosshairsGps, mdiMapMarkerOutline, mdiPencilOutline } from "@mdi/js";
import { useId } from "react";

import { SPOT_COMPOSER_COPY } from "@shared/features/spots/spotComposerCopy";

import { Button, IconButton } from "../../ui/controls";
import { MdiIcon } from "../../ui/MdiIcon";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { usePostedBefore } from "./usePostedBefore";

// Where the post goes, in one line. A new post's pin moves on the map next to
// the form (the pin's own note says so); an edited post keeps its place.
export function ComposerPlaceRow({ ctx }: { ctx: MapCtx }) {
  const copy = SPOT_COMPOSER_COPY[ctx.language];
  const describedBy = useId();
  const postedBefore = usePostedBefore(ctx.spots);
  if (!ctx.placing) {
    return (
      <div className="composer-place-row" role="group" aria-label={copy.selectedPlace}>
        <span className="composer-place-pin" aria-hidden="true"><MdiIcon path={mdiMapMarkerOutline} size={20} /></span>
        <span className="md-label-large one-line composer-place-name">
          {ctx.draftHubName ?? ctx.draftPlaceName ?? copy.selectedPointShort}
        </span>
      </div>
    );
  }
  const peek = ctx.composerDocked && ctx.composerLevel === "peek";
  // The place name gets the room: the pin says "here" and the group says
  // "where the post goes". On a phone the name itself lowers the sheet so the
  // pin can be moved; "Gotowe" brings the form back.
  const name = ctx.draftHubName ?? ctx.draftPlaceName ?? copy.selectedPointShort;
  // A bare point is where someone might mark a home, so the line stays there.
  const barePoint = !ctx.draftHubName && !ctx.draftPlaceName;
  const privacyShown = !postedBefore || barePoint;
  const place = (
    <>
      <span className="composer-place-pin" aria-hidden="true"><MdiIcon path={mdiMapMarkerOutline} size={20} /></span>
      <span className="md-label-large one-line composer-place-name" aria-live="polite" title={name}>
        {ctx.draftHubName ? <span className="visually-hidden">{copy.landsInHub} </span> : null}
        {name}
      </span>
    </>
  );
  return (
    <div className="composer-place">
      <div
        className="composer-place-row movable"
        role="group"
        aria-label={copy.selectedPlace}
        aria-describedby={describedBy}
      >
        {ctx.composerDocked && !peek ? (
          <button
            type="button"
            className="composer-place-change"
            title={copy.movePin}
            onClick={() => ctx.setComposerLevel("peek")}
          >
            {place}
            <span className="composer-place-edit" aria-hidden="true"><MdiIcon path={mdiPencilOutline} size={16} /></span>
            <span className="visually-hidden">{`, ${copy.movePin}`}</span>
          </button>
        ) : (
          place
        )}
        <IconButton
          icon={mdiCrosshairsGps}
          label={copy.myLocation}
          size={22}
          loading={ctx.locating}
          className="composer-place-locate"
          onClick={() => void ctx.locate(true, ctx.composerMapOffset())}
        />
        {peek ? (
          <Button compact mode="contained" onClick={ctx.raiseComposer}>
            {copy.movePinDone}
          </Button>
        ) : null}
      </div>
      <span id={describedBy} className="visually-hidden">
        {`${copy.movePinHelp} ${copy.locationPrivacy}`}
      </span>
      {/* The line keeps its space while hidden, so dragging the pin never moves the form. */}
      <p className={`md-body-small muted one-line composer-place-privacy${privacyShown ? "" : " concealed"}`}>
        {copy.privacyShort}
      </p>
    </div>
  );
}
