import { useId, useState } from "react";

import { activeUntilRange } from "@shared/features/spots/activeUntil";
import type { ComposerOption } from "@shared/features/spots/composerChips";
import { eventFieldProblem } from "@shared/features/spots/eventQuickChoices";
import {
  EVENT_TIME_COPY,
  eventEndsLine,
  eventNoteOf,
  eventStartOf,
  formatEventStart,
  MAX_EVENT_AHEAD_DAYS,
  MIN_EVENT_AHEAD_MS,
} from "@shared/features/spots/eventTime";
import { MAX_SCHEDULE_AHEAD_MS, MIN_SCHEDULE_AHEAD_MS, publishAtProblem, SCHEDULE_COPY } from "@shared/features/spots/schedule";
import type { LifetimeChoice } from "@shared/features/spots/useLifetimeChoice";
import { COMPOSER_OPTION_COPY } from "@shared/i18n/composerOptionCopy";
import { COMPOSER_TIME_COPY, PICKER_LABELS, pickerLocale } from "@shared/i18n/composerTimeCopy";
import { DAY_MS, steppedRange, type TimeRange } from "@shared/lib/dateTimeMath";
import { useMinuteClock } from "@shared/lib/useMinuteClock";

import { DateTimePanel } from "../../ui/dateTimePicker/DateTimePanel";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import type { ChipAnchors } from "./ComposerOptionChips";

const MINUTE_STEP = 5;

function AnonymousNote({ full, language }: { full: string; language: MapCtx["language"] }) {
  const copy = COMPOSER_OPTION_COPY[language];
  const [more, setMore] = useState(false);
  const id = useId();
  return (
    <div className="composer-option-help">
      <p className="md-body-small muted">
        <span className="composer-option-reason" data-reason="visibility" tabIndex={-1}>
          {copy.anonymousIsPublic}
        </span>{" "}
        {copy.anonymousShort}{" "}
        <button
          type="button"
          className="text-link md-body-small"
          aria-expanded={more}
          aria-controls={id}
          onClick={() => setMore((value) => !value)}
        >
          {more ? copy.less : copy.more}
        </button>
      </p>
      <p id={id} className="md-body-small muted" hidden={!more}>
        {full}
      </p>
    </div>
  );
}

// One helper line under the row while Later or an event is on. The picked
// moments come first, since the chips show only their names; then when the
// post disappears (the reason the lifetime chip gives on a tap) and where to
// meet.
function OptionHelperLine({
  ends,
  meetup,
  moments,
  safetyNote,
}: {
  ends: string | null;
  meetup: boolean;
  moments: string[];
  safetyNote: string;
}) {
  return (
    <p className="md-body-small muted composer-option-line">
      {moments.map((moment) => (
        <span key={moment} className="composer-option-value">
          {moment}{" "}
        </span>
      ))}
      {ends ? (
        <>
          <span className="composer-option-reason" data-reason="lifetime" tabIndex={-1}>
            {ends}
          </span>{" "}
        </>
      ) : null}
      {meetup ? safetyNote : null}
    </p>
  );
}

type Picker = { option: ComposerOption; label: string; value: number; range: TimeRange; onChange: (time: number) => void };

// What sits under the chip row: the date and time picker only while
// "Inny termin…" or a custom end is being picked, inline errors, the event's
// helper line, an old event's text and the anonymous note. The choices
// themselves are in the chips' menus.
export function ComposerOptionPanels({
  anchors,
  canSchedule,
  ctx,
  lifetime,
  meetupError,
  publishAtError,
}: {
  anchors: ChipAnchors;
  canSchedule: boolean;
  ctx: MapCtx;
  lifetime: LifetimeChoice;
  meetupError: string | null;
  publishAtError: string | null;
}) {
  const { t, language, editingSpot, composerOption, setComposerOption } = ctx;
  const copy = COMPOSER_OPTION_COPY[language];
  const baseId = useId();
  const eventCopy = EVENT_TIME_COPY[language];
  const scheduleCopy = SCHEDULE_COPY[language];
  const timeCopy = COMPOSER_TIME_COPY[language];
  const { locale, weekStart } = pickerLocale(language);
  // Rendered again every minute, so the ranges and the checks follow the clock.
  const now = useMinuteClock();
  const publishAt = canSchedule ? ctx.publishAt : null;
  const publishTime = publishAt ? new Date(publishAt).getTime() : null;
  const liveAt = publishTime ?? now;
  const keptStart = editingSpot ? eventStartOf(editingSpot) : null;
  // The text of an old event while no time replaces it yet.
  const oldText = ctx.isMeetup && editingSpot && !editingSpot.meetupStartsAt ? eventNoteOf(editingSpot) : null;
  const start = ctx.isMeetup && ctx.meetupStartsAt ? new Date(ctx.meetupStartsAt).getTime() : null;
  const eventProblem = ctx.isMeetup ? eventFieldProblem(ctx.meetupStartsAt, keptStart, liveAt, !!publishAt) : null;
  const scheduleProblem = publishAt ? publishAtProblem(publishAt, now) : null;
  const lifetimeLocked = start !== null;
  const messages = {
    event: meetupError ?? (eventProblem ? eventCopy.problems[eventProblem] : null),
    schedule: publishAtError ?? (scheduleProblem ? scheduleCopy.problems[scheduleProblem] : null),
    lifetime: !lifetimeLocked && lifetime.problem ? timeCopy.problems[lifetime.problem] : null,
  } satisfies Record<ComposerOption, string | null>;
  const pickIso = (set: (iso: string) => void) => (time: number) => set(new Date(time).toISOString());

  const picker: Picker | null =
    composerOption === "event" && start !== null
      ? {
          option: "event",
          label: eventCopy.when,
          value: start,
          range: { min: liveAt + MIN_EVENT_AHEAD_MS, max: liveAt + MAX_EVENT_AHEAD_DAYS * DAY_MS },
          onChange: pickIso(ctx.setMeetupStartsAt),
        }
      : composerOption === "schedule" && publishTime !== null
        ? {
            option: "schedule",
            label: scheduleCopy.timeLabel,
            value: publishTime,
            range: { min: now + MIN_SCHEDULE_AHEAD_MS, max: now + MAX_SCHEDULE_AHEAD_MS },
            onChange: pickIso(ctx.setPublishAt),
          }
        : composerOption === "lifetime" && lifetime.custom && !lifetimeLocked
          ? {
              option: "lifetime",
              label: timeCopy.activeUntil,
              value: lifetime.end,
              range: activeUntilRange(lifetime.start),
              onChange: lifetime.pickEnd,
            }
          : null;
  const messageId = (option: ComposerOption) => `${baseId}-${option}-message`;
  const anchorOf = (option: ComposerOption) => anchors[option === "schedule" ? "later" : option];

  return (
    <div className="composer-option-area">
      {picker ? (
        <>
          <span id={`${baseId}-label`} className="visually-hidden">
            {picker.label}
          </span>
          <DateTimePanel
            describedBy={messages[picker.option] ? messageId(picker.option) : undefined}
            id={`${baseId}-picker`}
            invalid={!!messages[picker.option]}
            labelledBy={`${baseId}-label`}
            labels={PICKER_LABELS[language]}
            locale={locale}
            range={steppedRange(picker.range, MINUTE_STEP)}
            step={MINUTE_STEP}
            trigger={anchorOf(picker.option)}
            value={picker.value}
            weekStart={weekStart}
            onChange={picker.onChange}
            onClose={(refocus) => {
              setComposerOption(null);
              if (refocus) anchorOf(picker.option).current?.focus();
            }}
          />
        </>
      ) : null}
      {(["event", "schedule", "lifetime"] as const).map((option) =>
        messages[option] ? (
          <p key={option} id={messageId(option)} className="inline-error" aria-live="polite">
            {messages[option]}
          </p>
        ) : null,
      )}
      {oldText ? (
        <p className="md-body-small composer-event-old">
          <span>{eventCopy.oldText(oldText)}</span> <span className="muted">{eventCopy.replaceHint}</span>
        </p>
      ) : null}
      {ctx.isMeetup || publishTime !== null ? (
        <OptionHelperLine
          moments={[
            ...(publishTime === null ? [] : [copy.laterAt(formatEventStart(publishTime, language, now))]),
            ...(start === null ? [] : [copy.eventAt(formatEventStart(start, language, now))]),
          ]}
          ends={start === null ? null : eventEndsLine(start, liveAt, language)}
          meetup={ctx.isMeetup}
          safetyNote={t.composerMeetupSafety}
        />
      ) : null}
      {ctx.isAnonymous && !editingSpot ? <AnonymousNote full={t.composerAnonymousHelp} language={language} /> : null}
    </div>
  );
}
