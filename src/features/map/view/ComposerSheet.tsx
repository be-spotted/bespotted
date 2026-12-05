import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, BackHandler, Keyboard, ScrollView, View } from "react-native";

import type { Spot, SpotWithMetrics } from "../../../app/types";
import { COMPOSER_PICTURE_COPY } from "../../../i18n/composerPictureCopy";
import { Icon } from "../../../ui/controls/Icon";
import { Avatar } from "../../../ui/lists/Avatar";
import { DateTimePanelOpened } from "../../../ui/dateTimePicker/DateTimePanel";
import { SheetHeader } from "../../../ui/overlays/Sheet";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { space } from "../../../ui/tokens/webTokens";
import { mediaUrlFor } from "../../../lib/media";
import { useMinuteClock } from "../../../lib/useMinuteClock";
import { ComposerCaptionField } from "../../spots/ComposerCaptionField";
import { ComposerFooter } from "../../spots/ComposerFooter";
import { ComposerMediaRow } from "../../spots/ComposerMediaRow";
import { ComposerOptionChips, useChipAnchors, type ChipKey } from "../../spots/ComposerOptionChips";
import { ComposerOptionPanels, type ComposerPanelsState } from "../../spots/ComposerOptionPanels";
import type { ComposerOption } from "../../spots/composerChips";
import { ComposerPlaceRow } from "../../spots/ComposerPlaceRow";
import type { ComposerLevel } from "../../spots/composerSheetStops";
import { EVENT_TIME_COPY } from "../../spots/eventTime";
import { SCHEDULE_COPY } from "../../spots/schedule";
import { SPOT_COMPOSER_COPY } from "../../spots/spotComposerCopy";
import { MAX_SPOT_TOPICS, captionTopics } from "../../spots/topics";
import type { ComposerPictures } from "../../spots/useComposerPictures";
import { useLifetimeChoice } from "../../spots/useLifetimeChoice";
import type { MentionSource } from "../../spots/useMentionSearch";
import { useRevealInForm } from "../../spots/useRevealInForm";
import type { SpotComposerError } from "../../spots/useSpotDraft";
import type { LocationStatus } from "../location/locationLogic";
import { ComposerSheetFrame } from "./ComposerSheetFrame";

const GENERAL_ERROR_FIELDS = ["caption", "topics", "meetupAt", "publishAt"];
const AVATAR = 40;

export type ComposerContext = ComposerPanelsState &
  MentionSource & {
    bottomUiInset: number;
    caption: string;
    composer: boolean;
    composerDocked: boolean;
    composerError: SpotComposerError | null;
    composerLevel: ComposerLevel;
    composerStops: { peek: number; expanded: number; full: number };
    confirmDeleteSpot: (spot: Spot) => void;
    discardComposer: () => void;
    /** The hub the new pin lands in; the map wires it (useDraftHubPlace). */
    draftHubName?: string | null;
    draftPlaceName: string | null;
    editingSpot: SpotWithMetrics | null;
    effectiveUserAvatar: string | null;
    locate: () => unknown;
    locationStatus: LocationStatus;
    photoRow: ComposerPictures;
    publish: () => Promise<void>;
    saving: boolean;
    setCaption: (caption: string) => void;
    setCaptionTouched: (touched: boolean) => void;
    setComposerError: (error: SpotComposerError | null) => void;
    setComposerLevel: (level: ComposerLevel) => void;
    setSpotTtlHours: (hours: number) => void;
    topUiInset: number;
    userName: string;
  };

// A docked composer that closes shrinks back into "+" with what it last
// showed; the post editor goes at once.
export function ComposerSheet({ ctx }: { ctx: ComposerContext }) {
  const shown = useRef<ComposerContext | null>(null);
  const [, setGone] = useState(0);
  if (ctx.composer) shown.current = ctx.composerDocked ? ctx : null;
  const leaving = ctx.composer ? null : shown.current;
  if (!ctx.composer && !leaving) return null;
  const onClosed = () => {
    shown.current = null;
    setGone((count) => count + 1);
  };
  return <ComposerForm ctx={leaving ?? ctx} closing={!!leaving} onClosed={onClosed} />;
}

// webapp ComposerSheet: new posts and the post editor in one step. The place
// row, the avatar with the text, the photo row, one row of option chips whose
// menus hold the choices, a picker and helper lines under it, and the primary
// button pinned at the bottom. Publish wears the disabled look until the post has text, and while
// an event has no photo or video, with that reason beside it.
function ComposerForm({ ctx, closing, onClosed }: { ctx: ComposerContext; closing: boolean; onClosed: () => void }) {
  const { colors } = useUiTheme();
  const scrollRef = useRef<ScrollView>(null);
  const form = useRevealInForm(scrollRef);
  const anchors = useChipAnchors();
  const [reasonShown, setReasonShown] = useState<ChipKey | null>(null);
  // Rendered again every minute, so the chips, the menus and the ranges follow the clock.
  const now = useMinuteClock();
  const { t, language, composerError, editingSpot, composerOption, setComposerOption } = ctx;
  const copy = SPOT_COMPOSER_COPY[language];
  const scheduleCopy = SCHEDULE_COPY[language];
  const tooManyTopics = captionTopics(ctx.caption).length > MAX_SPOT_TOPICS;
  const fieldError = (field: string) => (composerError?.field === field ? composerError.message : null);
  const captionError = fieldError("caption") ?? fieldError("topics") ?? (tooManyTopics ? t.tooManyTopics : null);
  // Posts of the demo live on the phone, and an edit changes a published post.
  const canSchedule = !editingSpot && !ctx.demo;
  const scheduling = canSchedule && ctx.publishAt !== null;
  const lifetime = useLifetimeChoice({
    draftKey: editingSpot?.id ?? "new",
    hours: ctx.spotTtlHours,
    publishAt: canSchedule ? ctx.publishAt : null,
    setHours: ctx.setSpotTtlHours,
  });
  // A custom end the server would refuse, while the event does not set the end.
  const ttlInvalid = !!lifetime.problem && !(ctx.isMeetup && ctx.meetupStartsAt);
  const generalError = composerError && !GENERAL_ERROR_FIELDS.includes(composerError.field ?? "") ? composerError : null;
  const docked = ctx.composerDocked;
  const anonymous = editingSpot ? !!editingSpot.isAnonymous : ctx.isAnonymous;
  // Publishing refuses an event without a photo or video, so the button says
  // so before the tap; an edit keeps the media of a post that is an event.
  const hasMedia = editingSpot
    ? editingSpot.isMeetup || !!editingSpot.mediaUrl || !!editingSpot.imageUrl
    : !!ctx.photoRow.video || ctx.photoRow.pictures.length > 0;
  const needsMedia = ctx.isMeetup && !hasMedia;

  // A reason brought up by a tap on a locked chip goes back to muted with
  // the next change of options.
  useEffect(() => setReasonShown(null), [composerOption, ctx.isAnonymous, ctx.isMeetup, ctx.meetupStartsAt]);

  // Back closes an open picker before it closes the composer; an open menu
  // takes Back first, as its own window.
  useEffect(() => {
    if (!composerOption) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setComposerOption(null);
      return true;
    });
    return () => subscription.remove();
  }, [composerOption, setComposerOption]);

  // A problem with a time opens its picker under the row; with the picker
  // already open, or no time to pick, screen readers go to the chip.
  const reveal = (option: ComposerOption) => {
    const chip = anchors[option === "schedule" ? "later" : option].current;
    const pickable = option !== "event" || !!ctx.meetupStartsAt;
    if (composerOption !== option && pickable) return setComposerOption(option);
    if (chip) AccessibilityInfo.sendAccessibilityEvent(chip, "focus");
  };

  useEffect(() => {
    if (!composerError?.field) return;
    if (composerError.field === "publishAt") return reveal("schedule");
    if (composerError.field === "meetupAt") return reveal("event");
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }, [composerError]);

  const title = editingSpot ? t.editPost : t.newSpot;
  const place = (
    <ComposerPlaceRow
      language={language}
      place={{
        draftHubName: ctx.draftHubName ?? null,
        draftPlaceName: ctx.draftPlaceName,
        lowered: docked && ctx.composerLevel === "peek",
        locating: ctx.locationStatus === "locating",
        movable: docked,
        onLocate: () => void ctx.locate(),
        onLower: () => {
          Keyboard.dismiss();
          ctx.setComposerLevel("peek");
        },
        onRaise: () => ctx.setComposerLevel("expanded"),
        spots: ctx.spots,
      }}
    />
  );
  const frame = (children: React.ReactNode) => (
    <ComposerSheetFrame
      closing={closing}
      onClosed={onClosed}
      docked={docked}
      label={title}
      level={ctx.composerLevel}
      stops={ctx.composerStops}
      topInset={ctx.topUiInset}
      onLevel={ctx.setComposerLevel}
    >
      {children}
    </ComposerSheetFrame>
  );

  if (docked && ctx.composerLevel === "peek") {
    return frame(<View style={{ paddingTop: space[3], paddingHorizontal: space[4], paddingBottom: space[4] + ctx.bottomUiInset }}>{place}</View>);
  }

  return frame(
    <>
      <SheetHeader nav={{ kind: "close", language, disabled: ctx.saving, onPress: ctx.discardComposer }} title={title} />
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: space[4],
          paddingTop: docked ? space[2] : space[4],
          paddingBottom: space[5],
          gap: docked ? 10 : space[4],
        }}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onLayout={form.onLayout}
        onScroll={form.onScroll}
      >
        {place}
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space[3], zIndex: 5 }}>
          {anonymous ? (
            // webapp .composer-place-icon.anonymous: the raised surface, no ring.
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={t.composerAnonymous}
              style={{ width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, backgroundColor: colors.surfaceRaised, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="incognito" size={20} color={colors.textSecondary} />
            </View>
          ) : (
            <Avatar uri={mediaUrlFor(ctx.effectiveUserAvatar)} name={ctx.userName} size={AVATAR} />
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <ComposerCaptionField
              autoFocus={!docked}
              disabled={ctx.saving}
              docked={docked}
              error={captionError}
              label={t.composerCaptionLabel}
              language={language}
              mentionSource={ctx}
              placeholder={t.composerCaptionPlaceholder}
              value={ctx.caption}
              onChange={(value) => {
                ctx.setCaption(value);
                if (composerError?.field === "topics") ctx.setComposerError(null);
              }}
              onFocus={() => {
                if (docked) ctx.setComposerLevel("full");
              }}
              // Leaving the field (the keyboard closes, the pin moves) is not
              // leaving the text unfinished: Publish stays off until it has text.
              onBlur={() => ctx.setCaptionTouched(true)}
            />
          </View>
        </View>
        {editingSpot ? null : (
          <ComposerMediaRow
            language={language}
            retryable={!!composerError?.retryable}
            row={ctx.photoRow}
            saving={ctx.saving}
            t={t}
            onRetry={() => void ctx.publish()}
          />
        )}
        <ComposerOptionChips
          anchors={anchors}
          canSchedule={canSchedule}
          ctx={ctx}
          lifetime={lifetime}
          now={now}
          onShowReason={(chip, reason) => {
            setReasonShown(chip);
            AccessibilityInfo.announceForAccessibility(reason);
          }}
        />
        <DateTimePanelOpened.Provider value={docked ? () => ctx.setComposerLevel("full") : null}>
          <ComposerOptionPanels
            canSchedule={canSchedule}
            ctx={ctx}
            lifetime={lifetime}
            meetupError={fieldError("meetupAt")}
            now={now}
            publishAtError={fieldError("publishAt")}
            reasonShown={reasonShown}
            t={t}
            onReveal={form.reveal}
          />
        </DateTimePanelOpened.Provider>
      </ScrollView>
      <ComposerFooter
        bottomInset={ctx.bottomUiInset}
        deleteLabel={t.deletePost}
        disabled={ctx.saving || ctx.photoRow.preparing || tooManyTopics || !ctx.caption.trim() || needsMedia}
        disabledReason={needsMedia ? EVENT_TIME_COPY[language].needsMedia : null}
        error={generalError}
        label={
          ctx.saving
            ? editingSpot
              ? copy.savingChanges
              : scheduling
                ? scheduleCopy.submitting
                : copy.checkingAndPublishing
            : ctx.photoRow.preparing
              ? COMPOSER_PICTURE_COPY[language].preparing
              : editingSpot
                ? t.savePostChanges
                : scheduling
                  ? scheduleCopy.submit
                  : t.publish
        }
        retryLabel={copy.retry}
        saving={ctx.saving}
        onDelete={editingSpot ? () => ctx.confirmDeleteSpot(editingSpot) : null}
        onRetry={() => void ctx.publish()}
        onSubmit={() => {
          if (ttlInvalid) return reveal("lifetime");
          Keyboard.dismiss();
          void ctx.publish();
        }}
      />
    </>,
  );
}
