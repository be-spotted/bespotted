import type { OperatorDayStats } from "@shared/lib/api/types";

import { COPY } from "../copy";
import { formatDay, formatNumber, formatWeekday } from "../format";
import { Table } from "../ui/Table";
import type { DayCount, StatsView } from "./statsModel";

const COLUMNS: ReadonlyArray<readonly [DayCount, string]> = [
  ["newAccounts", COPY.statsNewAccounts],
  ["activeAccounts", COPY.statsActiveAccounts],
  ["posts", COPY.statsPosts],
  ["replies", COPY.statsReplies],
  ["postsAnsweredInDay", COPY.statsAnsweredShort],
];

// Active accounts are distinct per day, so their sum over days means nothing.
const SUMMED = new Set<DayCount>(["newAccounts", "posts", "replies", "postsAnsweredInDay"]);

function DayRow({ day, today }: { day: OperatorDayStats; today: boolean }) {
  return (
    <tr className={today ? "today" : undefined}>
      <th scope="row">
        {formatWeekday(day.day)} {formatDay(day.day)}
        {today ? <span className="sr-only"> ({COPY.statsToday})</span> : null}
      </th>
      {COLUMNS.map(([key]) => (
        <td key={key} className={day[key] === 0 ? "n zero" : "n"}>{formatNumber(day[key])}</td>
      ))}
    </tr>
  );
}

// The same numbers as the charts, newest first, for exact values.
export function StatsTable({ view }: { view: StatsView }) {
  const newest = [...view.days].reverse();
  return (
    <details className="disclosure">
      <summary>{COPY.statsTableTitle}</summary>
      <Table label={COPY.statsTableTitle}>
        <thead>
          <tr>
            <th scope="col">{COPY.statsDay}</th>
            {COLUMNS.map(([key, label]) => <th key={key} scope="col" className="n">{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {newest.map((day) => <DayRow key={day.day} day={day} today={day.day === view.today} />)}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{COPY.statsSum}</th>
            {COLUMNS.map(([key]) => (
              <td key={key} className="n">{SUMMED.has(key) ? formatNumber(view.current[key]) : ""}</td>
            ))}
          </tr>
        </tfoot>
      </Table>
    </details>
  );
}
