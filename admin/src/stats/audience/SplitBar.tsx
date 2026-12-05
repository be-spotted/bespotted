import { formatNumber, formatPercent } from "../../format";
import type { RankedCount } from "./audienceTypes";

const COLORS = ["var(--chart-accounts)", "var(--chart-active)", "var(--chart-posts)", "var(--chart-replies)"];
const OTHER = "var(--bs-text-tertiary)";

type Props = { title: string; parts: readonly RankedCount[] };

// One whole split into parts: a thin bar for the shape, the legend for the
// numbers. A fifth part and beyond fold into the last color slot.
export function SplitBar({ title, parts }: Props) {
  const total = parts.reduce((sum, part) => sum + part.count, 0);
  const sorted = [...parts].sort((a, b) => b.count - a.count);
  const label = sorted.map((part) => `${part.name} ${formatPercent(part.count / Math.max(total, 1))}`).join(", ");
  return (
    <div className="card">
      <h3 className="chart-title">{title}</h3>
      <div className="split" role="img" aria-label={`${title}: ${label}`}>
        {sorted.map((part, index) =>
          part.count > 0 ? (
            <span key={part.name} style={{ flexGrow: part.count, background: COLORS[index] ?? OTHER }} />
          ) : null,
        )}
      </div>
      <ul className="split-legend">
        {sorted.map((part, index) => (
          <li key={part.name}>
            <span className="chart-key" style={{ background: COLORS[index] ?? OTHER }} aria-hidden="true" />
            <span className="ranked-name">{part.name}</span>
            <span className="num">{formatPercent(part.count / Math.max(total, 1))}</span>
            <span className="num muted">{formatNumber(part.count)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
