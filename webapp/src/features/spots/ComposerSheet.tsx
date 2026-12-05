import { useEffect, useRef } from "react";
import { mdiDeleteOutline, mdiIncognito } from "@mdi/js";

import { EVENT_TIME_COPY } from "@shared/features/spots/eventTime";
import { SCHEDULE_COPY } from "@shared/features/spots/schedule";
import { SPOT_COMPOSER_COPY } from "@shared/features/spots/spotComposerCopy";
import { COMPOSER_PICTURE_COPY } from "@shared/i18n/composerPictureCopy";
import { MAX_SPOT_TOPICS, captionTopics } from "@shared/features/spots/topics";
import { useLifetimeChoice } from "@shared/features/spots/useLifetimeChoice";

import { MdiIcon } from "../../ui/MdiIcon";
import { ProfileAvatar } from "../../ui/Avatar";
import { Button } from "../../ui/controls";
import { Sheet, SheetHeader } from "../../ui/Sheet";
import { mediaUrlFor } from "../../lib/media";
import type { ComposerOption } from "../map/controller/useComposerOption";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { SpotCaptionField } from "./ComposerFields";
import { ComposerOptionChips, useChipAnchors } from "./ComposerOptionChips";
import { ComposerOptionPanels } from "./ComposerOptionPanels";
import { ComposerPlaceRow } from "./ComposerPlaceRow";
import { ComposerMediaRow } from "./ComposerMediaRow";
import { useComposerSheetFrame } from "./useComposerSheetFrame";

// Port of view/ComposerSheet: new posts and the post editor. A new post's pin
// stays movable on the map while the form is open.
export function ComposerSheet({ ctx }: { ctx: MapCtx }) {
  const frame = useComposerSheetFrame(ctx);
  const scrollRef = useRef<HTMLDivElement>(null);
  const anchors = useChipAnchors();
  const { t, language, composerError, editingSpot, composerOption, setComposerOption } = ctx;
  const copy = SPOT_COMPOSER_COPY[language];
  const tooManyTopics = captionTopics(ctx.caption).length > MAX_SPOT_TOPICS;
  const fieldError = (field: string) =>
    composerError?.field === field ? composerError.message : null;
  const captionError =
    fieldError("caption") ?? fieldError("topics") ?? (tooManyTopics ? t.tooManyTopics : null);
  const scheduleCopy = SCHEDULE_COPY[language];
  // Posts of the demo live on the device, and an edit changes a published post.
  const canSchedule = !editingSpot && !ctx.demo;
  const scheduling = canSchedule && ctx.publishAt !== null;
  const lifetime = useLifetimeChoice({
    draftKey: ctx.composer ? (editingSpot?.id ?? "new") : "closed",
    hours: ctx.spotTtlHours,
    publishAt: canSchedule ? ctx.publishAt : null,
    setHours: ctx.setSpotTtlHours,
  });
  // A custom end the server would refuse, while the event does not set the end.
  const ttlInvalid = !!lifetime.problem && !(ctx.isMeetup && ctx.meetupStartsAt);
  // Publishing refuses an event without a photo or video, so the button says
  // so before the tap; an edit keeps the media of a post that is an event.
  const hasMedia = editingSpot
    ? editingSpot.isMeetup || !!editingSpot.mediaUrl || !!editingSpot.imageUrl
    : !!ctx.photoRow.video || ctx.photoRow.pictures.length > 0;
  const needsMedia = ctx.isMeetup && !hasMedia;
  const generalError =
    composerError &&
    !["caption", "topics", "meetupAt", "publishAt"].includes(composerError.field ?? "")
      ? composerError
      : null;

  // A problem with a time opens its picker under the row, which takes the
  // focus; with the picker already open, or no time to pick, the chip does.
  const reveal = (option: ComposerOption) => {
    const chip = anchors[option === "schedule" ? "later" : option].current;
    const pickable = option !== "event" || !!ctx.meetupStartsAt;
    if (composerOption === option || !pickable) chip?.focus();
    else setComposerOption(option);
  };

  useEffect(() => {
    if (!composerError?.field) return;
    if (composerError.field === "publishAt") return reveal("schedule");
    if (composerError.field === "meetupAt") return reveal("event");
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [composerError]);

  if (!ctx.composer) return null;
  const title = editingSpot ? t.editPost : t.newSpot;
  const sheetClass = `composer-sheet${frame.docked ? ` docked at-${ctx.composerLevel}` : ""}${frame.dragging ? " dragging" : ""}`;
  const puller = frame.docked ? (
    <div className="feed-puller" {...frame.drag}>
      <span className="feed-handle" />
    </div>
  ) : null;

  if (frame.peek) {
    return (
      <Sheet label={title} className={sheetClass} style={frame.style}>
        {puller}
        <div className="composer-peek">
          <ComposerPlaceRow ctx={ctx} />
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet label={title} className={sheetClass} style={frame.style}>
      {puller}
      <SheetHeader
        nav={{ kind: "close", language: ctx.language, disabled: ctx.saving, onClick: ctx.requestDiscardComposer }}
        title={title}
      />
      <div className="sheet-scroll composer-body" ref={scrollRef} onFocus={frame.onFocus}>
        <ComposerPlaceRow ctx={ctx} />
        <div className="composer-compose">
          {(editingSpot ? editingSpot.isAnonymous : ctx.isAnonymous) ? (
            <span className="composer-place-icon anonymous" role="img" aria-label={t.composerAnonymous}>
              <MdiIcon path={mdiIncognito} size={20} />
            </span>
          ) : (
            <ProfileAvatar
              avatarUri={mediaUrlFor(ctx.effectiveUserAvatarSmall)}
              name={ctx.userName}
              size={40}
            />
          )}
          <div className="composer-compose-field">
            <SpotCaptionField
              autoFocus={!frame.docked}
              disabled={ctx.saving}
              error={captionError}
              label={t.composerCaptionLabel}
              placeholder={t.composerCaptionPlaceholder}
              value={ctx.caption}
              mentionCtx={ctx}
              onChange={(value) => {
                ctx.setCaption(value);
                if (composerError?.field === "topics") ctx.setComposerError(null);
              }}
              onBlur={(next) => {
                // Moving the pin or using the place row first is not leaving
                // the caption unfinished; publishing still checks it.
                const toField = next instanceof Element && !!next.closest(".composer-body");
                if (!toField || next.closest(".composer-place-row")) return;
                ctx.setCaptionTouched(true);
                if (!ctx.caption.trim()) {
                  ctx.setComposerError({
                    code: "validation_error",
                    field: "caption",
                    message: copy.captionRequired,
                    retryable: false,
                  });
                }
              }}
            />
          </div>
        </div>
        {!editingSpot ? <ComposerMediaRow ctx={ctx} /> : null}
        <ComposerOptionChips anchors={anchors} canSchedule={canSchedule} ctx={ctx} lifetime={lifetime} />
        <ComposerOptionPanels
          anchors={anchors}
          canSchedule={canSchedule}
          ctx={ctx}
          lifetime={lifetime}
          meetupError={fieldError("meetupAt")}
          publishAtError={fieldError("publishAt")}
        />
      </div>
      <div className="sheet-footer">
        {generalError ? (
          <div className="composer-feedback" role="alert">
            <span className="md-body-medium">{generalError.message}</span>
            {generalError.retryable ? (
              <Button compact onClick={() => void ctx.publish()}>
                {copy.retry}
              </Button>
            ) : null}
          </div>
        ) : null}
        <div className="composer-footer-actions">
          {editingSpot ? (
            <Button
              danger
              icon={mdiDeleteOutline}
              disabled={ctx.saving}
              onClick={() => ctx.confirmDeleteSpot(editingSpot)}
            >
              {t.deletePost}
            </Button>
          ) : null}
          {needsMedia ? (
            <p className="composer-submit-reason md-body-small">
              {EVENT_TIME_COPY[language].needsMedia}
            </p>
          ) : null}
          <Button
            mode="contained"
            className="composer-submit"
            loading={ctx.saving}
            disabled={ctx.saving || ctx.preparingPictures || tooManyTopics || !ctx.caption.trim() || needsMedia}
            onClick={() => (ttlInvalid ? reveal("lifetime") : void ctx.publish())}
          >
            {ctx.saving
              ? editingSpot
                ? copy.savingChanges
                : scheduling
                  ? scheduleCopy.submitting
                  : copy.checkingAndPublishing
              : ctx.preparingPictures
                ? COMPOSER_PICTURE_COPY[language].preparing
                : editingSpot
                ? t.savePostChanges
                : scheduling
                  ? scheduleCopy.submit
                  : t.publish}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
