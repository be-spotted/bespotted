import { useId, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

import { COPY } from "../copy";
import { formatDay, formatNumber, formatWeekday, isWeekend } from "../format";
import { barWidth, countScale, labelEvery, labelledIndexes } from "./chartScale";
import { useElementWidth } from "./useElementWidth";

export type ChartSeries = { key: string; label: string; color: string; values: readonly number[] };

type Props = {
  title: string;
  days: readonly string[];
  today: string | null;
  // Stacked bottom up; two at most, so a legend stays short.
  series: readonly ChartSeries[];
  summary: string;
  readout: (index: number) => ReactNode;
  active: number | null;
  onActive: (index: number | null) => void;
};

const HEIGHT = 180;
const MARGIN = { top: 14, right: 4, bottom: 34, left: 30 };
const GAP = 2;
const RADIUS = 4;

// A bar with only its data end rounded, standing on the baseline.
const columnPath = (x: number, y: number, width: number, height: number, round: boolean) => {
  const r = round ? Math.min(RADIUS, width / 2, height) : 0;
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
};

function nextIndex(event: KeyboardEvent, active: number | null, count: number): number | null | undefined {
  const from = active ?? count;
  if (event.key === "ArrowLeft") return Math.max(0, from - 1);
  if (event.key === "ArrowRight") return active === null ? count - 1 : Math.min(count - 1, from + 1);
  if (event.key === "Home") return 0;
  if (event.key === "End") return count - 1;
  if (event.key === "Escape") return null;
  return undefined;
}

export function DayChart({ title, days, today, series, summary, readout, active, onActive }: Props) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [focused, setFocused] = useState(false);
  const readoutId = useId();
  const count = days.length;
  const totals = days.map((_, index) => series.reduce((sum, item) => sum + item.values[index], 0));
  const peak = Math.max(0, ...totals);
  const scale = countScale(peak);
  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const slot = plotWidth / Math.max(count, 1);
  const bar = barWidth(slot);
  const y = (value: number) => MARGIN.top + plotHeight - (value / scale.max) * plotHeight;
  const slotX = (index: number) => MARGIN.left + index * slot;
  const every = labelEvery(count, plotWidth);
  const labels = labelledIndexes(count, every);
  const peakIndex = peak > 0 ? totals.lastIndexOf(peak) : -1;

  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.floor((event.clientX - box.left - MARGIN.left) / slot);
    onActive(index >= 0 && index < count ? index : null);
  };

  return (
    <div className="card chart">
      <div className="chart-head">
        <h3 className="chart-title">
          {series.length === 1 ? <span className="chart-key" style={{ background: series[0].color }} aria-hidden="true" /> : null}
          {title}
        </h3>
        <span className="chart-readout" id={readoutId} aria-live={focused ? "polite" : "off"}>
          {active === null ? summary : readout(active)}
        </span>
      </div>
      {series.length > 1 ? (
        <div className="chart-legend">
          {series.map((item) => (
            <span key={item.key}>
              <span className="chart-key" style={{ background: item.color }} aria-hidden="true" />
              {item.label}
            </span>
          ))}
        </div>
      ) : null}
      <div
        ref={ref}
        className="chart-plot"
        tabIndex={0}
        role="group"
        aria-label={`${title}. ${COPY.statsChartHint}`}
        aria-describedby={readoutId}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={(event) => event.pointerType === "mouse" && onActive(null)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(event) => {
          const next = nextIndex(event, active, count);
          if (next === undefined) return;
          event.preventDefault();
          onActive(next);
        }}
      >
        {width > 0 ? (
          <svg width={width} height={HEIGHT} aria-hidden="true">
            {days.map((day, index) =>
              isWeekend(day) ? (
                <rect key={day} className="chart-weekend" x={slotX(index)} y={MARGIN.top} width={slot} height={plotHeight} />
              ) : null,
            )}
            {active !== null ? (
              <rect className="chart-cursor" x={slotX(active)} y={MARGIN.top - 6} width={slot} height={plotHeight + 6} rx={3} />
            ) : null}
            {scale.ticks.map((tick) => (
              <g key={tick}>
                {tick > 0 ? <line className="chart-grid" x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} /> : null}
                <text x={MARGIN.left - 6} y={y(tick)} dy="0.32em" textAnchor="end">{formatNumber(tick)}</text>
              </g>
            ))}
            {days.map((day, index) => {
              const x = slotX(index) + (slot - bar) / 2;
              if (totals[index] === 0) {
                return <rect key={day} className="chart-zero" x={x} y={y(0) - 2} width={bar} height={2} rx={1} />;
              }
              let base = 0;
              const drawn = series.filter((item) => item.values[index] > 0);
              return (
                <g key={day}>
                  {drawn.map((item, position) => {
                    const top = base + item.values[index];
                    const last = position === drawn.length - 1;
                    const y0 = y(base);
                    const y1 = y(top) + (last ? 0 : GAP);
                    base = top;
                    return <path key={item.key} d={columnPath(x, y1, bar, Math.max(1, y0 - y1), last)} style={{ fill: item.color }} />;
                  })}
                </g>
              );
            })}
            {peakIndex >= 0 ? (
              <text x={slotX(peakIndex) + slot / 2} y={y(peak) - 5} textAnchor="middle" className="chart-peak">
                {formatNumber(peak)}
              </text>
            ) : null}
            <line className="chart-base" x1={MARGIN.left} x2={width - MARGIN.right} y1={y(0)} y2={y(0)} />
            {labels.map((index) => {
              const day = days[index];
              const isToday = day === today;
              const cx = Math.min(Math.max(slotX(index) + slot / 2, MARGIN.left + 14), width - 18);
              return (
                <text key={day} x={cx} y={HEIGHT - MARGIN.bottom + 16} textAnchor="middle" className={isToday ? "tick-today" : undefined}>
                  {isToday ? COPY.statsToday : formatDay(day)}
                  {every === 1 ? <tspan x={cx} dy="1.25em">{formatWeekday(day)}</tspan> : null}
                </text>
              );
            })}
            {peak === 0 ? (
              <text className="chart-empty" x={MARGIN.left + plotWidth / 2} y={MARGIN.top + plotHeight / 2} textAnchor="middle">
                {COPY.statsEmptyChart}
              </text>
            ) : null}
          </svg>
        ) : null}
      </div>
    </div>
  );
}
