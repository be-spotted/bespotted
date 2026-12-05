import { useState } from "react";

import { COPY } from "../copy";
import { formatLongDay, formatMonth, formatWeekday } from "../format";
import { Button } from "../ui/Button";
import { monthWeeks, shiftMonth, type HubDay } from "./hubModel";
import type { CalendarEvent } from "./ics";

type Props = { events: CalendarEvent[]; today: string; upcoming: HubDay[] };

const eventTime = (time: string | null) => time ?? COPY.hubAllDay;

function DayEvents({ title, days }: { title: string; days: HubDay[] }) {
  return (
    <div className="hub-agenda">
      <h3 className="hub-agenda-title">{title}</h3>
      {days.length ? (
        <ul className="hub-rows">
          {days.flatMap(({ day, events }) =>
            events.map((event) => (
              <li key={`${day}/${event.key}`} className="hub-row">
                <span className="hub-time">
                  {days.length > 1 || title === COPY.hubNext ? `${formatLongDay(day)}, ` : ""}
                  {event.time ? (event.endTime ? `${event.time} - ${event.endTime}` : event.time) : COPY.hubAllDay}
                </span>
                <span className="hub-what">
                  <span>{event.summary || COPY.hubUntitled}</span>
                  {event.location ? <span className="muted small">{event.location}</span> : null}
                </span>
              </li>
            )),
          )}
        </ul>
      ) : (
        <p className="muted small">{COPY.hubNoEvents}</p>
      )}
    </div>
  );
}

export function MonthCalendar({ events, today, upcoming }: Props) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [picked, setPicked] = useState<string | null>(null);
  const weeks = monthWeeks(events, month);
  const pickedDay = picked ? weeks.flat().find((cell) => cell.day === picked) : undefined;
  const move = (by: number) => {
    setMonth((current) => shiftMonth(current, by));
    setPicked(null);
  };

  return (
    <>
      <div className="card-head">
        <h2 className="hub-month">{formatMonth(month)}</h2>
        <span className="spacer" />
        <Button small variant="quiet" aria-label={COPY.hubPrevMonth} onClick={() => move(-1)}>‹</Button>
        <Button small onClick={() => { setMonth(today.slice(0, 7)); setPicked(null); }}>{COPY.hubToday}</Button>
        <Button small variant="quiet" aria-label={COPY.hubNextMonth} onClick={() => move(1)}>›</Button>
      </div>
      <div className="hub-grid" role="grid" aria-label={formatMonth(month)}>
        <div className="hub-week hub-weekdays" role="row">
          {weeks[0].map((cell) => <span key={cell.day} role="columnheader">{formatWeekday(cell.day)}</span>)}
        </div>
        {weeks.map((week) => (
          <div key={week[0].day} className="hub-week" role="row">
            {week.map((cell) => (
              <button
                key={cell.day}
                type="button"
                role="gridcell"
                className="hub-cell"
                data-outside={!cell.inMonth || undefined}
                data-today={cell.day === today || undefined}
                aria-pressed={cell.day === picked}
                aria-label={`${formatLongDay(cell.day)}${cell.events.length ? `, ${cell.events.length}` : ""}`}
                onClick={() => setPicked(cell.day === picked ? null : cell.day)}
              >
                <span className="hub-date">{Number(cell.day.slice(8))}</span>
                {cell.events.slice(0, 3).map((event) => (
                  <span key={event.key} className="hub-chip">
                    <span className="hub-chip-time">{eventTime(event.time)}</span> {event.summary || COPY.hubUntitled}
                  </span>
                ))}
                {cell.events.length > 3 ? <span className="hub-more">+{cell.events.length - 3}</span> : null}
              </button>
            ))}
          </div>
        ))}
      </div>
      {pickedDay ? (
        <DayEvents title={formatLongDay(pickedDay.day)} days={[pickedDay]} />
      ) : (
        <DayEvents title={COPY.hubNext} days={upcoming.slice(0, 5)} />
      )}
    </>
  );
}
