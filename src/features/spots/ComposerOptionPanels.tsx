import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";

import type { AppLanguage, Spot } from "../../app/types";
import type { COPY } from "../../i18n/copy";
import { COMPOSER_OPTION_COPY } from "../../i18n/composerOptionCopy";
import { COMPOSER_TIME_COPY, PICKER_LABELS, pickerLocale } from "../../i18n/composerTimeCopy";
import { DAY_MS, steppedRange, type TimeRange } from "../../lib/dateTimeMath";
import { DateTimePanel } from "../../ui/dateTimePicker/DateTimePanel";
import { useMotion } from "../../ui/motion/motion";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { duration, space } from "../../ui/tokens/webTokens";
import { activeUntilRange } from "./activeUntil";
import type { ChipKey } from "./ComposerOptionChips";
import type { ComposerChipState, ComposerOption } from "./composerChips";
import { ComposerError, ComposerNote } from "./ComposerTimeText";
import { eventFieldProblem } from "./eventQuickChoices";
import {
  EVENT_TIME_COPY,
  eventEndsLine,
  eventNoteOf,
  eventStartOf,
  formatEventStart,
  MAX_EVENT_AHEAD_DAYS,
  MIN_EVENT_AHEAD_MS,
} from "./eventTime";
import type { PanelReveal } from "./formReveal";
import { MAX_SCHEDULE_AHEAD_MS, MIN_SCHEDULE_AHEAD_MS, publishAtProblem, SCHEDULE_COPY } from "./schedule";
import type { LifetimeChoice } from "./useLifetimeChoice";

const MINUTE_STEP = 5;

type Line = { y: number; height: number };

// The picker fades in where it stands; it never slides content.
function FadeIn({ children, onLayout }: { children: ReactNode; onLayout: (event: LayoutChangeEvent) => void }) {
  const motion = useMotion();
  const shown = useSharedValue(motion.reduced ? 1 : 0);
  useEffect(() => {
    shown.value = motion.timing(1, duration.fast);
  }, []);
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }));
  return (
    <Animated.View onLayout={onLayout} style={fade}>
      {children}
    </Animated.View>
  );
}

// "Anonymous posts are always public." leads the line; a tap on the locked
// visibility chip brings it up from muted (reasonShown).
function AnonymousNote({ full, language, reasonShown }: { full: string; language: AppLanguage; reasonShown: boolean }) {
  const { colors } = useUiTheme();
  const copy = COMPOSER_OPTION_COPY[language];
  const [more, setMore] = useState(false);
  return (
    <View style={{ gap: space[1] }}>
      <ComposerNote>
        <Text style={{ color: reasonShown ? colors.textPrimary : colors.textSecondary }}>{copy.anonymousIsPublic}</Text>{" "}
        {copy.anonymousShort}{" "}
        <Text
          accessibilityRole="button"
          accessibilityState={{ expanded: more }}
          onPress={() => setMore((value) => !value)}
          style={{ color: colors.accent, textDecorationLine: "underline" }}
        >
          {more ? copy.less : copy.more}
        </Text>
      </ComposerNote>
      {more ? <ComposerNote>{full}</ComposerNote> : null}
    </View>
  );
}

// One helper line under the row while Later or an event is on: the picked
// moments first, since the chips show only their names, then when the post
// disappears (the reason the lifetime chip gives on a tap) and where to meet.
function OptionHelperLine({
  ends,
  endsShown,
  meetup,
  moments,
  safetyNote,
}: {
  ends: string | null;
  endsShown: boolean;
  meetup: boolean;
  moments: string[];
  safetyNote: string;
}) {
  const { colors } = useUiTheme();
  return (
    <ComposerNote>
      {moments.map((moment) => (
        <Text key={moment} style={{ color: colors.textPrimary }}>
          {moment}{" "}
        </Text>
      ))}
      {ends ? <Text style={{ color: endsShown ? colors.textPrimary : colors.textSecondary }}>{ends} </Text> : null}
      {meetup ? safetyNote : null}
    </ComposerNote>
  );
}

export type ComposerPanelsState = ComposerChipState & { editingSpot: Spot | null };

type Picker = { option: ComposerOption; label: string; value: number; range: TimeRange; onChange: (time: number) => void };

// webapp ComposerOptionPanels: what sits under the chip row. The date and
// time picker only while "Inny termin…" or a custom end is being picked,
// inline errors, an old event's text, one helper line and the anonymous
// note. The choices themselves are in the chips' menus. An opened picker or
// a reason brought up by a chip scrolls the form just enough (onReveal).
export function ComposerOptionPanels({
  canSchedule,
  ctx,
  lifetime,
  meetupError,
  now,
  onReveal,
  publishAtError,
  reasonShown,
  t,
}: {
  canSchedule: boolean;
  ctx: ComposerPanelsState;
  lifetime: LifetimeChoice;
  meetupError: string | null;
  now: number;
  onReveal: (reveal: PanelReveal) => void;
  publishAtError: string | null;
  reasonShown: ChipKey | null;
  t: (typeof COPY)[AppLanguage];
}) {
  const { language, editingSpot, composerOption, setComposerOption } = ctx;
  const copy = COMPOSER_OPTION_COPY[language];
  const eventCopy = EVENT_TIME_COPY[language];
  const scheduleCopy = SCHEDULE_COPY[language];
  const timeCopy = COMPOSER_TIME_COPY[language];
  const { locale, weekStart } = pickerLocale(language);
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

  // Where the area, the open picker and the reason lines sit, to scroll a
  // picker as it opens or grows, or a reason line as it comes up.
  const area = useRef<Line>({ y: 0, height: 0 });
  const pickerTop = useRef<number | null>(null);
  const lines = useRef<Partial<Record<ChipKey, Line>>>({});
  const revealPicker = () => {
    if (pickerTop.current === null) return;
    onReveal({ top: area.current.y + pickerTop.current, end: area.current.y + area.current.height });
  };
  const lineLayout = (key: ChipKey) => (event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    lines.current[key] = { y, height };
  };
  const pickerOpen = picker !== null;
  useEffect(() => {
    if (!pickerOpen) pickerTop.current = null;
  }, [pickerOpen]);
  useEffect(() => {
    const line = reasonShown ? lines.current[reasonShown] : undefined;
    if (!line) return;
    const top = area.current.y + line.y;
    onReveal({ top, end: top + line.height });
  }, [reasonShown]);

  return (
    <View
      onLayout={(event) => {
        const { y, height } = event.nativeEvent.layout;
        area.current = { y, height };
        revealPicker();
      }}
      style={{ gap: space[2] }}
    >
      {picker ? (
        <FadeIn
          key={picker.option}
          onLayout={(event) => {
            pickerTop.current = event.nativeEvent.layout.y;
            revealPicker();
          }}
        >
          <DateTimePanel
            invalid={!!messages[picker.option]}
            label={picker.label}
            labels={PICKER_LABELS[language]}
            locale={locale}
            range={steppedRange(picker.range, MINUTE_STEP)}
            step={MINUTE_STEP}
            value={picker.value}
            weekStart={weekStart}
            onChange={picker.onChange}
            onClose={() => setComposerOption(null)}
          />
        </FadeIn>
      ) : null}
      {(["event", "schedule", "lifetime"] as const).map((option) =>
        messages[option] ? <ComposerError key={option}>{messages[option]}</ComposerError> : null,
      )}
      {oldText ? (
        <ComposerNote tone="primary">
          {eventCopy.oldText(oldText)} <ComposerNote>{eventCopy.replaceHint}</ComposerNote>
        </ComposerNote>
      ) : null}
      {ctx.isMeetup || publishTime !== null ? (
        <View onLayout={lineLayout("lifetime")}>
          <OptionHelperLine
            moments={[
              ...(publishTime === null ? [] : [copy.laterAt(formatEventStart(publishTime, language, now))]),
              ...(start === null ? [] : [copy.eventAt(formatEventStart(start, language, now))]),
            ]}
            ends={start === null ? null : eventEndsLine(start, liveAt, language)}
            endsShown={reasonShown === "lifetime"}
            meetup={ctx.isMeetup}
            safetyNote={t.composerMeetupSafety}
          />
        </View>
      ) : null}
      {ctx.isAnonymous && !editingSpot ? (
        <View onLayout={lineLayout("visibility")}>
          <AnonymousNote full={t.composerAnonymousHelp} language={language} reasonShown={reasonShown === "visibility"} />
        </View>
      ) : null}
    </View>
  );
}
