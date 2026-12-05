import { COMPOSER_OPTION_COPY } from "../../i18n/composerOptionCopy";
import { COMPOSER_TIME_COPY } from "../../i18n/composerTimeCopy";
import { SPOT_TTL_OPTIONS } from "../../lib/configConstants";
import type { ComposerChip, ComposerChipState, ComposerOption } from "./composerChips";
import { ttlPresetLabel } from "./composerChips";
import { defaultEventStart, eventQuickChoices } from "./eventQuickChoices";
import { EVENT_TIME_COPY } from "./eventTime";
import { publishQuickChoices } from "./publishQuickChoices";
import { defaultPublishAt, SCHEDULE_COPY } from "./schedule";
import type { LifetimeChoice } from "./useLifetimeChoice";

/** One single-choice row of a chip's menu; each client maps it to its own menu row. */
export type ChipMenuRow = {
  key: string;
  label: string;
  checked: boolean;
  /** A line above the row: it starts a group of its own. */
  divided?: boolean;
  pick: () => void;
};

export type ChipMenu = { label: string; rows: ChipMenuRow[] };

export type ChipMenuInput = {
  canSchedule: boolean;
  chip: Pick<ComposerChip, "key">;
  ctx: ComposerChipState;
  lifetime: Pick<LifetimeChoice, "custom" | "pickPreset" | "pickCustom">;
  now: number;
  /** Opens the date and time picker under the chip row, or closes it with null. */
  openPicker: (option: ComposerOption | null) => void;
};

type Quick = { key: string; label: string; value: number | null };

const iso = (time: number) => new Date(time).toISOString();

// Quick times as single-choice rows, then "Inny termin…", which opens the
// picker under the chip row. The current time is checked once: on its quick
// row, or on "Inny termin…" when it is none of them.
function timeRows(
  quick: Quick[],
  current: number | null,
  other: string,
  pick: (time: number) => void,
  pickOther: () => void,
): ChipMenuRow[] {
  const offered = quick.filter((choice): choice is Quick & { value: number } => choice.value !== null);
  const onQuick = offered.some((choice) => choice.value === current);
  return [
    ...offered.map((choice): ChipMenuRow => ({
      key: choice.key,
      label: choice.label,
      checked: choice.value === current,
      pick: () => pick(choice.value),
    })),
    { key: "other", label: other, checked: current !== null && !onQuick, pick: pickOther },
  ];
}

// The menu each value chip opens under the finger, for the web and the app.
// Picking a row applies it; a picker under the row opens only for
// "Inny termin…" or a custom end.
export function composerChipMenu({ canSchedule, chip, ctx, lifetime, now, openPicker }: ChipMenuInput): ChipMenu | null {
  const { t, language } = ctx;
  const copy = COMPOSER_OPTION_COPY[language];
  const publishAt = canSchedule ? ctx.publishAt : null;
  const liveAt = publishAt ? new Date(publishAt).getTime() : now;

  if (chip.key === "event") {
    const eventCopy = EVENT_TIME_COPY[language];
    const choices = eventQuickChoices(now, liveAt);
    const start = ctx.isMeetup && ctx.meetupStartsAt ? new Date(ctx.meetupStartsAt).getTime() : null;
    const setStart = (time: number) => {
      ctx.setIsMeetup(true);
      ctx.setMeetupStartsAt(iso(time));
    };
    const quick = [
      { key: "today", label: eventCopy.today, value: choices.today },
      { key: "tomorrow", label: eventCopy.tomorrow, value: choices.tomorrow },
      { key: "saturday", label: eventCopy.saturday, value: choices.saturday },
    ];
    return {
      label: copy.event,
      rows: [
        ...timeRows(
          quick,
          start,
          eventCopy.other,
          (time) => {
            setStart(time);
            openPicker(null);
          },
          () => {
            if (start === null) setStart(defaultEventStart(now, liveAt));
            openPicker("event");
          },
        ),
        {
          key: "off",
          label: copy.eventOff,
          divided: true,
          checked: !ctx.isMeetup,
          pick: () => {
            ctx.setIsMeetup(false);
            ctx.setMeetupStartsAt(null);
            openPicker(null);
          },
        },
      ],
    };
  }

  if (chip.key === "later") {
    const timeCopy = COMPOSER_TIME_COPY[language];
    const current = publishAt ? new Date(publishAt).getTime() : null;
    const choices = publishQuickChoices(now, current ?? new Date(defaultPublishAt(now)).getTime());
    const quick = [
      { key: "tonight", label: timeCopy.tonight, value: choices.tonight },
      { key: "tomorrow", label: timeCopy.tomorrowMorning, value: choices.tomorrowMorning },
      { key: "week", label: timeCopy.nextWeek, value: choices.nextWeek },
    ];
    return {
      label: SCHEDULE_COPY[language].toggle,
      rows: [
        ...timeRows(
          quick,
          current,
          EVENT_TIME_COPY[language].other,
          (time) => {
            ctx.setPublishAt(iso(time));
            openPicker(null);
          },
          () => {
            if (current === null) ctx.setPublishAt(defaultPublishAt(now));
            openPicker("schedule");
          },
        ),
        {
          key: "off",
          label: copy.laterOff,
          divided: true,
          checked: current === null,
          pick: () => {
            ctx.setPublishAt(null);
            openPicker(null);
          },
        },
      ],
    };
  }

  if (chip.key === "lifetime") {
    return {
      label: ctx.editingSpot ? t.editActiveFor : t.composerActiveFor,
      rows: [
        ...SPOT_TTL_OPTIONS.map((option): ChipMenuRow => ({
          key: String(option.hours),
          label: ttlPresetLabel(t, option),
          checked: !lifetime.custom && ctx.spotTtlHours === option.hours,
          pick: () => {
            lifetime.pickPreset(option.hours);
            openPicker(null);
          },
        })),
        {
          key: "custom",
          label: copy.lifetimeCustom,
          checked: lifetime.custom,
          pick: () => {
            lifetime.pickCustom();
            openPicker("lifetime");
          },
        },
      ],
    };
  }

  if (chip.key === "visibility") {
    return {
      label: t.composerVisibility,
      rows: (["public", "followers"] as const).map((value) => ({
        key: value,
        label: value === "public" ? t.composerPublic : t.composerFollowers,
        checked: ctx.spotVisibility === value,
        pick: () => ctx.setSpotVisibility(value),
      })),
    };
  }

  return null;
}
