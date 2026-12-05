import { formatNumber } from "../../format";
import type { RankedCount } from "./audienceTypes";

type Props = { title: string; rows: readonly RankedCount[]; postsLabel?: string; limit?: number };

// One row per item, biggest first, with its bar scaled to the largest.
export function RankedBars({ title, rows, postsLabel, limit = 6 }: Props) {
  const shown = [...rows].sort((a, b) => b.count - a.count).slice(0, limit);
  const top = Math.max(1, ...shown.map((row) => row.count));
  return (
    <div className="card">
      <h3 className="chart-title">{title}</h3>
      <ol className="ranked">
        {shown.map((row) => (
          <li key={row.name}>
            <span className="ranked-name">{row.name}</span>
            <span className="ranked-value num">
              {formatNumber(row.count)}
              {postsLabel && row.posts !== undefined ? (
                <span className="muted"> · {formatNumber(row.posts)} {postsLabel}</span>
              ) : null}
            </span>
            <span className="ranked-track" aria-hidden="true">
              <span className="ranked-bar" style={{ width: `${(row.count / top) * 100}%` }} />
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
