import { useState } from "react";

import type { OperatorDayStats } from "@shared/lib/api/types";

import { COPY } from "../copy";
import { formatDecimal, formatLongDay, formatNumber } from "../format";
import { DayChart, type ChartSeries } from "./DayChart";
import type { StatsView } from "./statsModel";

type Count = "newAccounts" | "activeAccounts" | "replies";

const values = (days: readonly OperatorDayStats[], key: keyof Omit<OperatorDayStats, "day">) =>
  days.map((day) => day[key]);

const single = (key: Count, label: string, color: string, days: readonly OperatorDayStats[]): ChartSeries[] => [
  { key, label, color, values: values(days, key) },
];

// Four small charts with one shared cursor: pointing at a day in one shows
// the same day in all of them.
export function ActivityCharts({ view }: { view: StatsView }) {
  const [active, setActive] = useState<number | null>(null);
  const { days, current, today } = view;
  const dayNames = days.map((day) => day.day);
  const dayLabel = (index: number) => formatLongDay(dayNames[index]);
  const valueLine = (index: number, value: number) => (
    <>
      {dayLabel(index)}: <strong>{formatNumber(value)}</strong>
    </>
  );
  const shared = { days: dayNames, today, active, onActive: setActive };
  const answered = values(days, "postsAnsweredInDay");
  const posts = values(days, "posts");
  const total = (amount: number) => `${COPY.statsTotal}: ${formatNumber(amount)}`;
  const averageActive = current.activeAccounts / Math.max(days.length, 1);

  return (
    <div className="charts">
      <DayChart
        {...shared}
        title={COPY.statsNewAccounts}
        series={single("newAccounts", COPY.statsNewAccounts, "var(--chart-accounts)", days)}
        summary={total(current.newAccounts)}
        readout={(index) => valueLine(index, days[index].newAccounts)}
      />
      <DayChart
        {...shared}
        title={COPY.statsActiveAccounts}
        series={single("activeAccounts", COPY.statsActiveAccounts, "var(--chart-active)", days)}
        summary={`${COPY.statsAvgPerDay}: ${formatDecimal(averageActive)}`}
        readout={(index) => valueLine(index, days[index].activeAccounts)}
      />
      <DayChart
        {...shared}
        title={COPY.statsPosts}
        series={[
          { key: "answered", label: COPY.statsAnswered, color: "var(--chart-posts)", values: answered },
          {
            key: "unanswered",
            label: COPY.statsUnanswered,
            color: "var(--chart-unanswered)",
            values: posts.map((count, index) => count - answered[index]),
          },
        ]}
        summary={total(current.posts)}
        readout={(index) => (
          <>
            {dayLabel(index)}: <strong>{formatNumber(posts[index])}</strong>, {COPY.statsWithAnswer}{" "}
            <strong>{formatNumber(answered[index])}</strong>
          </>
        )}
      />
      <DayChart
        {...shared}
        title={COPY.statsReplies}
        series={single("replies", COPY.statsReplies, "var(--chart-replies)", days)}
        summary={total(current.replies)}
        readout={(index) => valueLine(index, days[index].replies)}
      />
    </div>
  );
}
