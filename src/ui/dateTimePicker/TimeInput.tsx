import React, { useRef, useState } from "react";
import { Text, TextInput, View, type TextStyle } from "react-native";

import {
  CLOCK_SIZE,
  stepClockField,
  typedClockValue,
  withLocalTime,
  type ClockField,
} from "../../lib/dateTimeMath";
import { useUiTheme } from "../theme/UiTheme";
import { radius, space } from "../tokens/webTokens";

const pad = (value: number) => String(value).padStart(2, "0");

// webapp .time-input-field: 56 wide, 16/24 tabular digits, the field border.
const FIELD = { width: 56, minHeight: 48, paddingVertical: 10 } as const;
const DIGITS: TextStyle = { fontSize: 16, lineHeight: 24, fontVariant: ["tabular-nums"] };
const COLON = { fontSize: 16, lineHeight: 24, fontWeight: "500" } as const;

// Hour and minute on a 24 hour clock. A focused field starts empty with the
// current value as its hint, so what is typed is exactly the digits: "10"
// sets 10, a first digit that cannot grow ("3") sets it at once and the hour
// moves on to the minute. Leaving with one digit sets it; leaving empty keeps
// the value. Screen readers step it like a slider, the minute by `step`.
export function TimeInput({
  hourLabel,
  invalid,
  label,
  minuteLabel,
  onChange,
  onProblem,
  step,
  value,
}: {
  hourLabel: string;
  invalid: boolean;
  label: string;
  minuteLabel: string;
  onChange: (time: number) => void;
  /** An hour or minute that does not exist, kept until the next digit. */
  onProblem?: (field: ClockField | null) => void;
  step: number;
  value: number;
}) {
  const { colors } = useUiTheme();
  const minuteRef = useRef<TextInput>(null);
  const date = new Date(value);
  const parts: Record<ClockField, number> = { hour: date.getHours(), minute: date.getMinutes() };
  const [drafts, setDrafts] = useState<Partial<Record<ClockField, string>>>({});
  const [focused, setFocused] = useState<ClockField | null>(null);
  const [problem, setProblem] = useState<ClockField | null>(null);
  const report = (next: ClockField | null) => {
    setProblem(next);
    onProblem?.(next);
  };
  // Moving to the minute ends the hour before React renders again, so the
  // handlers read drafts from here, never from the last render.
  const draftsRef = useRef(drafts);

  const setDraft = (field: ClockField, draft: string | undefined) => {
    draftsRef.current = { ...draftsRef.current, [field]: draft };
    setDrafts(draftsRef.current);
  };
  const commit = (field: ClockField, next: number) => {
    report(null);
    const hour = field === "hour" ? next : parts.hour;
    const minute = field === "minute" ? next : parts.minute;
    onChange(withLocalTime(value, hour, minute));
  };

  const type = (field: ClockField, text: string) => {
    const before = draftsRef.current[field] ?? "";
    const clean = text.replace(/\D/g, "");
    // Two digits that set nothing (25 for an hour) start over with the next one.
    const digits = (before.length >= 2 && clean.length > before.length ? clean.slice(before.length) : clean).slice(-2);
    const number = typedClockValue(field, digits);
    if (number === null) {
      setDraft(field, digits);
      // Two digits that set nothing are out of range; fewer may still grow.
      report(digits.length === 2 ? field : null);
      return;
    }
    setDraft(field, undefined);
    commit(field, number);
    if (field === "hour") minuteRef.current?.focus();
  };

  const leave = (field: ClockField) => {
    const draft = draftsRef.current[field];
    setDraft(field, undefined);
    setFocused((current) => (current === field ? null : current));
    if (draft && Number(draft) < CLOCK_SIZE[field]) commit(field, Number(draft));
  };

  const stepField = (field: ClockField, direction: 1 | -1) => {
    setDraft(field, undefined);
    commit(field, stepClockField(parts[field], direction, CLOCK_SIZE[field], field === "minute" ? step : 1));
  };

  const input = (field: ClockField) => {
    const active = focused === field;
    return (
      <TextInput
        ref={field === "minute" ? minuteRef : undefined}
        accessibilityLabel={field === "hour" ? hourLabel : minuteLabel}
        accessibilityRole="adjustable"
        accessibilityValue={{ min: 0, max: CLOCK_SIZE[field] - 1, now: parts[field] }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) =>
          stepField(field, event.nativeEvent.actionName === "increment" ? 1 : -1)
        }
        keyboardType="number-pad"
        autoComplete="off"
        contextMenuHidden
        value={active ? (drafts[field] ?? "") : pad(parts[field])}
        placeholder={pad(parts[field])}
        placeholderTextColor={colors.textTertiary}
        onFocus={() => {
          setDraft(field, "");
          setFocused(field);
        }}
        onChangeText={(text) => type(field, text)}
        onBlur={() => leave(field)}
        style={[
          DIGITS,
          {
            width: FIELD.width,
            minHeight: FIELD.minHeight,
            paddingVertical: FIELD.paddingVertical,
            paddingHorizontal: 0,
            textAlign: "center",
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: invalid || problem === field ? colors.danger : active ? colors.focus : colors.borderStrong,
            color: colors.textPrimary,
            backgroundColor: colors.surface,
          },
        ]}
      />
    );
  };

  return (
    <View accessibilityLabel={label} style={{ flexDirection: "row", alignItems: "center", gap: space[1] }}>
      {input("hour")}
      <Text accessibilityElementsHidden importantForAccessibility="no" style={[COLON, { color: colors.textPrimary }]}>
        :
      </Text>
      {input("minute")}
    </View>
  );
}
