import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { dateFormat } from "../../lib/dateFormat";
import {
  isDayInRange,
  isSameLocalDay,
  monthIndex,
  monthStart,
  monthWeeks,
  startOfLocalDay,
  type TimeRange,
} from "../../lib/dateTimeMath";
import { IconButton } from "../controls/IconButton";
import { useUiTheme } from "../theme/UiTheme";
import { space } from "../tokens/webTokens";

// webapp/src/styles/dateTimePicker.css: 40dp round days in 40 tall rows, in
// a grid at most 336 wide, a 44 tall head with the month and its arrows.
const GRID_MAX_WIDTH = 336;
const DAY_SIZE = 40;
const CELL_HEIGHT = 40;
const HEAD_HEIGHT = 44;
const WEEKDAY_HEIGHT = 28;
const DISABLED_OPACITY = 0.4;
const TITLE = { fontSize: 14, lineHeight: 20, fontWeight: "500" } as const;
const DAY_TEXT = { fontSize: 14, lineHeight: 20 } as const;
const WEEKDAY_TEXT = { fontSize: 11, lineHeight: 16, fontWeight: "600" } as const;

// A month of days: a tap picks one, days outside the range are disabled, the
// week starts on `weekStart` and weeks already over are left out.
export function CalendarGrid({
  label,
  locale,
  nextLabel,
  onPick,
  previousLabel,
  range,
  value,
  weekStart,
}: {
  label: string;
  locale: string;
  nextLabel: string;
  onPick: (day: Date) => void;
  previousLabel: string;
  range: TimeRange;
  value: number;
  weekStart: number;
}) {
  const { colors } = useUiTheme();
  const firstDay = startOfLocalDay(range.min);
  const lastDay = startOfLocalDay(range.max);
  const clampDay = (day: Date) => (day < firstDay ? firstDay : day > lastDay ? lastDay : day);
  const valueDay = startOfLocalDay(value).getTime();
  const [month, setMonth] = useState(() => monthIndex(clampDay(new Date(valueDay))));

  useEffect(() => {
    setMonth(monthIndex(clampDay(new Date(valueDay))));
  }, [valueDay]);

  const weeks = monthWeeks(month, weekStart);
  const today = Date.now();
  const title = dateFormat(locale, "monthYear").format(monthStart(month));
  const spansMonths = monthIndex(firstDay) !== monthIndex(lastDay);

  return (
    <View style={{ gap: space[1] }}>
      <View style={{ minHeight: HEAD_HEIGHT, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text
          accessibilityLiveRegion="polite"
          style={[TITLE, { color: colors.textPrimary, paddingLeft: space[1] }]}
        >
          {title.charAt(0).toUpperCase() + title.slice(1)}
        </Text>
        {spansMonths ? (
          <View style={{ flexDirection: "row" }}>
            <IconButton
              icon="chevron-left"
              label={previousLabel}
              disabled={month <= monthIndex(firstDay)}
              onPress={() => setMonth((current) => current - 1)}
            />
            <IconButton
              icon="chevron-right"
              label={nextLabel}
              disabled={month >= monthIndex(lastDay)}
              onPress={() => setMonth((current) => current + 1)}
            />
          </View>
        ) : null}
      </View>
      <View accessibilityLabel={`${label}, ${title}`} style={{ width: "100%", maxWidth: GRID_MAX_WIDTH }}>
        <View style={{ flexDirection: "row", height: WEEKDAY_HEIGHT, alignItems: "center" }}>
          {weeks[0].map((day) => (
            <Text
              key={day.getDay()}
              accessibilityLabel={dateFormat(locale, "weekdayLong").format(day)}
              style={[WEEKDAY_TEXT, { flex: 1, textAlign: "center", color: colors.textSecondary }]}
            >
              {dateFormat(locale, "weekdayNarrow").format(day)}
            </Text>
          ))}
        </View>
        {weeks.map((week) => (
          <View key={week[0].getTime()} style={{ flexDirection: "row" }}>
            {week.map((day) => {
              const selected = isSameLocalDay(day, value);
              const enabled = isDayInRange(day, range);
              const outside = monthIndex(day) !== month;
              const isToday = isSameLocalDay(day, today);
              const text = selected
                ? colors.onAccent
                : outside || !enabled
                  ? colors.textTertiary
                  : colors.textPrimary;
              return (
                <View key={day.getTime()} style={{ flex: 1, height: CELL_HEIGHT, alignItems: "center", justifyContent: "center" }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={dateFormat(locale, "weekdayDayMonth").format(day)}
                    accessibilityState={{ selected, disabled: !enabled }}
                    disabled={!enabled}
                    onPress={() => onPick(day)}
                    hitSlop={{ left: 4, right: 4 }}
                    style={({ pressed }) => ({
                      width: DAY_SIZE,
                      height: DAY_SIZE,
                      borderRadius: DAY_SIZE / 2,
                      borderWidth: 1,
                      borderColor: selected || isToday ? colors.accent : "transparent",
                      backgroundColor: selected ? colors.accent : pressed ? colors.surfaceHover : "transparent",
                      alignItems: "center",
                      justifyContent: "center",
                      opacity: enabled ? 1 : DISABLED_OPACITY,
                    })}
                  >
                    <Text style={[DAY_TEXT, { color: text }]}>{day.getDate()}</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}
