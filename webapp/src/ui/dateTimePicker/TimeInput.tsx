import { useRef, useState } from "react";

import {
  CLOCK_SIZE as SIZE,
  stepClockField,
  typedClockValue,
  withLocalTime,
  type ClockField,
} from "@shared/lib/dateTimeMath";

const pad = (value: number) => String(value).padStart(2, "0");

// Hour and minute on a 24 hour clock. Typing two digits (or one that cannot
// grow) sets the field, the arrow keys step it. An hour or minute that does
// not exist is reported through `onProblem` and kept until the next digit,
// so the reason stays readable after the field goes back on blur.
export function TimeInput({
  describedBy,
  hourLabel,
  invalid,
  label,
  minuteLabel,
  onChange,
  onProblem,
  problemId,
  step,
  value,
}: {
  describedBy: string | undefined;
  hourLabel: string;
  invalid: boolean;
  label: string;
  minuteLabel: string;
  onChange: (time: number) => void;
  onProblem: (field: ClockField | null) => void;
  problemId: string;
  step: number;
  value: number;
}) {
  const minuteRef = useRef<HTMLInputElement>(null);
  const date = new Date(value);
  const parts: Record<ClockField, number> = { hour: date.getHours(), minute: date.getMinutes() };
  const [drafts, setDrafts] = useState<Partial<Record<ClockField, string>>>({});
  // Moving focus to the minute fires the hour's blur before React re-renders,
  // so the handlers read drafts from here, never from the last render.
  const draftsRef = useRef(drafts);
  const [problem, setProblem] = useState<ClockField | null>(null);
  const report = (next: ClockField | null) => {
    setProblem(next);
    onProblem(next);
  };

  const commit = (field: ClockField, next: number) => {
    report(null);
    const hour = field === "hour" ? next : parts.hour;
    const minute = field === "minute" ? next : parts.minute;
    onChange(withLocalTime(value, hour, minute));
  };
  const setDraft = (field: ClockField, draft: string | undefined) => {
    draftsRef.current = { ...draftsRef.current, [field]: draft };
    setDrafts(draftsRef.current);
  };

  // A tap can put the caret anywhere in the shown value (touch browsers move it
  // after focus), so the typed digit is read from the input event itself and
  // appended to what was typed so far; the value shown before never mixes in.
  const type = (field: ClockField, raw: string, typed: string | null, inputType: string) => {
    const before = draftsRef.current[field] ?? "";
    const digits = inputType.startsWith("delete")
      ? ""
      : typed === null
        ? raw.replace(/\D/g, "").slice(-2)
        : (before.length >= 2 ? "" : before).concat(typed.replace(/\D/g, "")).slice(-2);
    const number = typedClockValue(field, digits);
    if (number === null) {
      setDraft(field, digits);
      // Two digits that set nothing are out of range; fewer may still grow.
      report(digits.length === 2 ? field : null);
      return;
    }
    setDraft(field, undefined);
    commit(field, number);
    if (field === "hour") minuteRef.current?.select();
  };

  const leave = (field: ClockField) => {
    const draft = draftsRef.current[field];
    setDraft(field, undefined);
    if (draft && Number(draft) < SIZE[field]) commit(field, Number(draft));
  };

  const onKeyDown = (field: ClockField, event: React.KeyboardEvent) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    setDraft(field, undefined);
    const direction = event.key === "ArrowUp" ? 1 : -1;
    commit(field, stepClockField(parts[field], direction, SIZE[field], field === "minute" ? step : 1));
  };

  const input = (field: ClockField) => (
    <input
      ref={field === "minute" ? minuteRef : undefined}
      className="md-text-input md-body-large time-input-field"
      inputMode="numeric"
      autoComplete="off"
      role="spinbutton"
      aria-label={field === "hour" ? hourLabel : minuteLabel}
      aria-valuemin={0}
      aria-valuemax={SIZE[field] - 1}
      aria-valuenow={parts[field]}
      aria-invalid={invalid || problem === field || undefined}
      aria-describedby={[problem === field ? problemId : null, describedBy].filter(Boolean).join(" ") || undefined}
      value={drafts[field] ?? pad(parts[field])}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => {
        const native = event.nativeEvent as InputEvent;
        type(field, event.target.value, native.data ?? null, native.inputType ?? "");
      }}
      onBlur={() => leave(field)}
      onKeyDown={(event) => onKeyDown(field, event)}
    />
  );

  return (
    <div className="time-input" role="group" aria-label={label}>
      {input("hour")}
      <span className="md-title-medium" aria-hidden="true">
        :
      </span>
      {input("minute")}
    </div>
  );
}
