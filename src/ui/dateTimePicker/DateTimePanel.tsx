import React, { createContext, useContext, useEffect, useState } from "react";
import { Text, View } from "react-native";

import type { DateTimePickerLabels } from "../../i18n/composerTimeCopy";
import { pickDay, type ClockField, type TimeRange } from "../../lib/dateTimeMath";
import { Button } from "../controls/Button";
import { useUiTheme } from "../theme/UiTheme";
import { radius, space } from "../tokens/webTokens";
import { CalendarGrid } from "./CalendarGrid";
import { TimeInput } from "./TimeInput";

const ERROR = { fontSize: 13, lineHeight: 16 } as const;

/** Told when a picker opens; the docked composer rises to full, as the calendar is taller than its middle stop. */
export const DateTimePanelOpened = createContext<(() => void) | null>(null);

// webapp/src/ui/dateTimePicker/DateTimePanel.tsx: the open picker, the month
// grid and the clock with "Done". It closes on Done (its form closes it on
// Back too); closing keeps the value. An hour or minute that does not exist
// is said under the clock.
export function DateTimePanel({
  invalid,
  label,
  labels,
  locale,
  onChange,
  onClose,
  range,
  step,
  value,
  weekStart,
}: {
  invalid: boolean;
  label: string;
  labels: DateTimePickerLabels;
  locale: string;
  onChange: (time: number) => void;
  onClose: () => void;
  /** Already stepped (steppedRange), so every offered time is a step. */
  range: TimeRange;
  step: number;
  value: number;
  weekStart: number;
}) {
  const { colors } = useUiTheme();
  const [timeProblem, setTimeProblem] = useState<ClockField | null>(null);
  const opened = useContext(DateTimePanelOpened);
  useEffect(() => opened?.(), []);
  return (
    <View
      accessibilityLabel={label}
      style={{
        gap: space[3],
        padding: space[3],
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radius.md,
      }}
    >
      <CalendarGrid
        label={labels.calendar}
        locale={locale}
        nextLabel={labels.nextMonth}
        previousLabel={labels.previousMonth}
        range={range}
        value={value}
        weekStart={weekStart}
        onPick={(day) => onChange(pickDay(value, day, range))}
      />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[3] }}>
        <TimeInput
          hourLabel={labels.hour}
          invalid={invalid}
          label={labels.time}
          minuteLabel={labels.minute}
          step={step}
          value={value}
          onChange={onChange}
          onProblem={setTimeProblem}
        />
        <Button label={labels.done} size="compact" onPress={onClose} />
      </View>
      {timeProblem ? (
        <Text accessibilityLiveRegion="polite" style={[ERROR, { color: colors.danger }]}>
          {timeProblem === "hour" ? labels.badHour : labels.badMinute}
        </Text>
      ) : null}
    </View>
  );
}
