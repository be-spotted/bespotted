import { mdiChevronLeft, mdiChevronRight } from "@mdi/js";
import { useEffect, useRef, useState } from "react";

import { dateFormat } from "@shared/lib/dateFormat";
import { useMinuteClock } from "@shared/lib/useMinuteClock";
import {
  addLocalDays,
  isDayInRange,
  isSameLocalDay,
  monthIndex,
  monthStart,
  monthWeeks,
  startOfLocalDay,
  type TimeRange,
} from "@shared/lib/dateTimeMath";

import { IconButton } from "../controls";

const KEY_DAYS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

// A month of days as an ARIA grid. Arrows move the focus, Enter or a click
// picks the day, days outside the range are disabled. Every month has six
// rows, so moving between months never changes the calendar's height.
export function CalendarGrid({
  autoFocus,
  label,
  locale,
  nextLabel,
  onPick,
  previousLabel,
  range,
  value,
  weekStart,
}: {
  autoFocus: boolean;
  label: string;
  locale: string;
  nextLabel: string;
  onPick: (day: Date) => void;
  previousLabel: string;
  range: TimeRange;
  value: number;
  weekStart: number;
}) {
  const firstDay = startOfLocalDay(range.min);
  const lastDay = startOfLocalDay(range.max);
  const clampDay = (day: Date) =>
    day < firstDay ? firstDay : day > lastDay ? lastDay : day;
  const [focused, setFocused] = useState(() => clampDay(startOfLocalDay(value)));
  const [month, setMonth] = useState(() => monthIndex(focused));
  const gridRef = useRef<HTMLTableElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const moved = useRef(autoFocus);
  const paged = useRef(false);

  const weeks = monthWeeks(month, weekStart);
  const today = useMinuteClock();
  const title = dateFormat(locale, "monthYear").format(monthStart(month));
  const spansMonths = monthIndex(firstDay) !== monthIndex(lastDay);

  const valueDay = startOfLocalDay(value).getTime();
  useEffect(() => {
    const day = clampDay(new Date(valueDay));
    setFocused(day);
    setMonth(monthIndex(day));
  }, [valueDay]);

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    gridRef.current
      ?.querySelector<HTMLButtonElement>(`[data-day="${focused.getTime()}"]`)
      ?.focus({ preventScroll: true });
  }, [focused]);

  // The arrow that reaches the last month turns disabled under the focus,
  // which would drop it to the page: it moves to the other arrow instead.
  useEffect(() => {
    if (!paged.current) return;
    paged.current = false;
    const active = document.activeElement;
    if (active instanceof HTMLButtonElement && !active.disabled) return;
    navRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [month]);

  const focusDay = (day: Date) => {
    const next = clampDay(day);
    moved.current = true;
    setFocused(next);
    setMonth(monthIndex(next));
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = KEY_DAYS[event.key];
    const column = (focused.getDay() - weekStart + 7) % 7;
    let next: Date | null = null;
    if (step) next = addLocalDays(focused, step);
    else if (event.key === "Home") next = addLocalDays(focused, -column);
    else if (event.key === "End") next = addLocalDays(focused, 6 - column);
    else if (event.key === "PageUp" || event.key === "PageDown") {
      const delta = event.key === "PageUp" ? -1 : 1;
      next = new Date(focused.getFullYear(), focused.getMonth() + delta, focused.getDate());
    }
    if (!next) return;
    event.preventDefault();
    focusDay(next);
  };

  const showMonth = (delta: number) => {
    const target = month + delta;
    paged.current = true;
    setMonth(target);
    setFocused(clampDay(monthStart(target)));
  };

  return (
    <div className="calendar">
      <div className="calendar-head">
        <span className="md-title-small calendar-title" aria-live="polite">
          {title.charAt(0).toUpperCase() + title.slice(1)}
        </span>
        {spansMonths ? (
          <div ref={navRef} className="calendar-nav">
            <IconButton
              icon={mdiChevronLeft}
              label={previousLabel}
              disabled={month <= monthIndex(firstDay)}
              onClick={() => showMonth(-1)}
            />
            <IconButton
              icon={mdiChevronRight}
              label={nextLabel}
              disabled={month >= monthIndex(lastDay)}
              onClick={() => showMonth(1)}
            />
          </div>
        ) : null}
      </div>
      <table ref={gridRef} className="calendar-grid" role="grid" aria-label={`${label}, ${title}`} onKeyDown={onKeyDown}>
        <thead>
          <tr>
            {weeks[0].map((day) => (
              <th key={day.getDay()} scope="col" abbr={dateFormat(locale, "weekdayLong").format(day)} className="md-label-small">
                {dateFormat(locale, "weekdayNarrow").format(day)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0].getTime()}>
              {week.map((day) => {
                const selected = isSameLocalDay(day, value);
                const enabled = isDayInRange(day, range);
                const outside = monthIndex(day) !== month;
                return (
                  <td key={day.getTime()} role="gridcell" aria-selected={selected}>
                    <button
                      type="button"
                      data-day={day.getTime()}
                      className={`calendar-day md-body-medium${selected ? " selected" : ""}${
                        outside ? " outside" : ""
                      }${isSameLocalDay(day, today) ? " today" : ""}`}
                      aria-label={dateFormat(locale, "weekdayDayMonth").format(day)}
                      aria-current={isSameLocalDay(day, today) ? "date" : undefined}
                      disabled={!enabled}
                      tabIndex={day.getTime() === focused.getTime() ? 0 : -1}
                      onClick={() => {
                        focusDay(day);
                        onPick(day);
                      }}
                    >
                      {day.getDate()}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
