import { useEffect, useId, useRef, useState, type RefObject } from "react";

import type { DateTimePickerLabels } from "@shared/i18n/composerTimeCopy";
import { pickDay, type ClockField, type TimeRange } from "@shared/lib/dateTimeMath";

import { Button } from "../controls";
import { CalendarGrid } from "./CalendarGrid";
import { TimeInput } from "./TimeInput";
import { useRevealInScroll } from "./useRevealInScroll";

// The open picker: the month grid and the clock with "Done". It closes on
// Done, Escape, or a tap anywhere outside it and its trigger; closing keeps
// the value. Opening scrolls the form just enough
// to show all of it.
export function DateTimePanel({
  describedBy,
  id,
  invalid,
  labelledBy,
  labels,
  locale,
  onChange,
  onClose,
  range,
  step,
  trigger,
  value,
  weekStart,
}: {
  describedBy: string | undefined;
  id: string;
  invalid: boolean;
  labelledBy: string;
  labels: DateTimePickerLabels;
  locale: string;
  onChange: (time: number) => void;
  /** `refocus` is false for a tap outside: the focus goes where the tap went. */
  onClose: (refocus: boolean) => void;
  range: TimeRange;
  step: number;
  trigger: RefObject<HTMLElement | null>;
  value: number;
  weekStart: number;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const problemId = useId();
  const [timeProblem, setTimeProblem] = useState<ClockField | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useRevealInScroll(panelRef);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (panelRef.current?.contains(target) || trigger.current?.contains(target)) return;
      closeRef.current(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [trigger]);

  return (
    <div
      ref={panelRef}
      id={id}
      className="date-time-panel"
      role="group"
      aria-labelledby={labelledBy}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        onClose(true);
      }}
    >
      <CalendarGrid
        autoFocus
        label={labels.calendar}
        locale={locale}
        nextLabel={labels.nextMonth}
        previousLabel={labels.previousMonth}
        range={range}
        value={value}
        weekStart={weekStart}
        onPick={(day) => onChange(pickDay(value, day, range))}
      />
      <div className="date-time-footer">
        <TimeInput
          describedBy={describedBy}
          hourLabel={labels.hour}
          invalid={invalid}
          label={labels.time}
          minuteLabel={labels.minute}
          problemId={problemId}
          step={step}
          value={value}
          onChange={onChange}
          onProblem={setTimeProblem}
        />
        <Button compact onClick={() => onClose(true)}>
          {labels.done}
        </Button>
      </div>
      {timeProblem ? (
        <p id={problemId} className="inline-error" aria-live="polite">
          {timeProblem === "hour" ? labels.badHour : labels.badMinute}
        </p>
      ) : null}
    </div>
  );
}
