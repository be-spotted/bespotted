import type { AppLanguage, Spot, SpotVisibility } from "../../app/types";
import type { COPY } from "../../i18n/copy";
import { COMPOSER_OPTION_COPY } from "../../i18n/composerOptionCopy";
import { COMPOSER_TIME_COPY, durationLabel, pickerLocale } from "../../i18n/composerTimeCopy";
import { DEFAULT_SPOT_TTL_HOURS, SPOT_TTL_OPTIONS } from "../../lib/configConstants";
import { formatWeekdayDateTime } from "../../lib/dateFormat";
import { HOUR_MS } from "../../lib/dateTimeMath";
import { EVENT_VISIBLE_AFTER_START_HOURS, eventExpiresAt } from "./eventTime";
import { SCHEDULE_COPY } from "./schedule";
import { shortLength, widestLengths } from "./shortMoment";
import { closestTtl, editedSpotTtlHours } from "./spotTtl";

export type ComposerOption = "event" | "lifetime" | "schedule";

type Copy = (typeof COPY)[AppLanguage];
type CopyKey = keyof Copy;
type Update<T> = (value: T | ((previous: T) => T)) => void;

/** Material Design Icons names: the web maps them to @mdi/js paths, the app draws them from the font. */
export type ComposerChipIcon = "calendar-account-outline" | "clock-outline";

export type ComposerChip = {
  key: "event" | "lifetime" | "visibility" | "anonymous" | "later";
  /** What the chip shows now. */
  text: string;
  /** Every text the chip can show in this language: the widest sets its width. */
  alternatives: string[];
  label: string;
  /** A leading icon that tells two time chips apart; always shown, so it never resizes. */
  icon?: ComposerChipIcon;
  selected: boolean;
  /** Does not apply now: the reason is its description and a tap brings its line up. */
  disabledReason?: string;
  /** A chip without a menu (Anonymous): a tap flips it. */
  onPress?: () => void;
};

/** The composer state the chips read and change; the web map context and the app both have it. */
export type ComposerChipState = {
  t: Copy;
  language: AppLanguage;
  editingSpot: Spot | null;
  composerOption: ComposerOption | null;
  setComposerOption: (option: ComposerOption | null) => void;
  publishAt: string | null;
  setPublishAt: (publishAt: string | null) => void;
  isMeetup: boolean;
  setIsMeetup: (isMeetup: boolean) => void;
  meetupAt: string;
  meetupStartsAt: string | null;
  setMeetupStartsAt: (startsAt: string | null) => void;
  isAnonymous: boolean;
  setIsAnonymous: Update<boolean>;
  spotTtlHours: number;
  spotVisibility: SpotVisibility;
  setSpotVisibility: Update<SpotVisibility>;
};

export type ComposerChipInput = {
  canSchedule: boolean;
  ctx: ComposerChipState;
  customEnd: number | null;
  now: number;
};

export function formatPickerMoment(time: number, language: AppLanguage): string {
  return formatWeekdayDateTime(time, pickerLocale(language).locale);
}

export const ttlPresetLabel = (t: Copy, option: (typeof SPOT_TTL_OPTIONS)[number]) =>
  String(t[option.labelKey as CopyKey] ?? option.label);

/** An edit keeps the post's own end until another lifetime is picked. */
export function keptSpotEnd(editingSpot: Spot | null, value: number): number | null {
  return editingSpot?.expiresAt &&
    editedSpotTtlHours(editingSpot, closestTtl(editingSpot, SPOT_TTL_OPTIONS), value) === undefined
    ? new Date(editingSpot.expiresAt).getTime()
    : null;
}

// The chips under the text, in a fixed order. None of them ever leaves the row
// or changes its width. Event and Later show only their name (the picked time
// starts the helper line and is in the label), so the five fit two rows on a
// phone. A value chip opens its menu (composerChipMenus); an option that does
// not apply keeps its look and says why on a tap.
export function composerChips({ canSchedule, ctx, customEnd, now }: ComposerChipInput): ComposerChip[] {
  const { t, language, editingSpot, setComposerOption } = ctx;
  const copy = COMPOSER_OPTION_COPY[language];
  const moment = (time: number) => formatPickerMoment(time, language);
  const scheduleToggle = SCHEDULE_COPY[language].toggle;
  const publishAt = canSchedule ? ctx.publishAt : null;
  const liveAt = publishAt ? new Date(publishAt).getTime() : now;
  const eventStart = ctx.isMeetup && ctx.meetupStartsAt ? new Date(ctx.meetupStartsAt).getTime() : null;
  const anonymous = editingSpot ? !!editingSpot.isAnonymous : ctx.isAnonymous;
  const presets = SPOT_TTL_OPTIONS.map((option) => ttlPresetLabel(t, option));

  const preset = SPOT_TTL_OPTIONS.find((option) => option.hours === ctx.spotTtlHours);
  const keptEnd = customEnd === null ? keptSpotEnd(editingSpot, ctx.spotTtlHours) : null;
  const end =
    eventStart !== null
      ? eventExpiresAt(eventStart, liveAt)
      : keptEnd ?? (customEnd === null && preset ? null : liveAt + ctx.spotTtlHours * HOUR_MS);
  // An event's post ends a fixed time after its start: the chip says that,
  // in the same words as the line under the event, not a second number.
  const afterStart =
    eventStart !== null && end === eventStart + EVENT_VISIBLE_AFTER_START_HOURS * HOUR_MS;
  const lifetime = afterStart
    ? copy.lifetimeAfterStart
    : end !== null
      ? shortLength(Math.max(1, Math.round((end - liveAt) / HOUR_MS)), language)
      : preset
        ? ttlPresetLabel(t, preset)
        : shortLength(ctx.spotTtlHours, language);
  const lifetimeLong =
    end === null
      ? lifetime
      : keptEnd !== null || eventStart !== null
        ? COMPOSER_TIME_COPY[language].until(moment(end))
        : durationLabel(ctx.spotTtlHours, language);
  const visibility = ctx.spotVisibility === "followers" ? t.composerFollowers : t.composerPublic;

  const chips: ComposerChip[] = [
    {
      key: "event",
      icon: "calendar-account-outline",
      text: copy.event,
      alternatives: [copy.event],
      label: eventStart !== null ? `${copy.event}: ${moment(eventStart)}` : ctx.isMeetup ? copy.event : `${copy.event}, ${copy.off}`,
      selected: ctx.isMeetup,
    },
    {
      key: "lifetime",
      text: lifetime,
      alternatives: [...presets, ...widestLengths(language), copy.lifetimeAfterStart],
      label: `${t.composerActiveFor}: ${lifetimeLong}`,
      // Two looks: the outline for the default, the fill once changed.
      selected: eventStart === null && (customEnd !== null || ctx.spotTtlHours !== DEFAULT_SPOT_TTL_HOURS),
      // An event with a time disappears after it: the server sets its lifetime.
      disabledReason: eventStart !== null ? copy.lifetimeByEvent : undefined,
    },
    {
      key: "visibility",
      text: anonymous ? t.composerPublic : visibility,
      alternatives: [t.composerPublic, t.composerFollowers],
      label: `${t.composerVisibility}: ${anonymous ? t.composerPublic : visibility}`,
      selected: !anonymous && ctx.spotVisibility === "followers",
      disabledReason: anonymous ? copy.anonymousIsPublic : undefined,
    },
  ];
  if (!editingSpot) {
    chips.push({
      key: "anonymous",
      text: copy.anonymous,
      alternatives: [copy.anonymous],
      label: copy.anonymous,
      selected: ctx.isAnonymous,
      onPress: () => {
        setComposerOption(null);
        ctx.setIsAnonymous((value) => !value);
      },
    });
  }
  if (canSchedule) {
    chips.push({
      key: "later",
      icon: "clock-outline",
      text: copy.later,
      alternatives: [copy.later],
      label: publishAt ? `${scheduleToggle}: ${moment(new Date(publishAt).getTime())}` : `${scheduleToggle}, ${copy.off}`,
      selected: !!publishAt,
    });
  }
  return chips;
}
