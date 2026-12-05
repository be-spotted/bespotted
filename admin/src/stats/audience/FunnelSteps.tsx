import { COPY } from "../../copy";
import { formatNumber, formatPercent } from "../../format";
import type { FunnelStep } from "./audienceTypes";

// Steps left to right on wide screens, stacked on a phone; each bar is its
// share of the first step, and the line under it the step-to-step rate.
export function FunnelSteps({ steps }: { steps: readonly FunnelStep[] }) {
  const first = Math.max(1, steps[0]?.count ?? 1);
  return (
    <div className="card">
      <h3 className="chart-title">{COPY.audienceFunnel}</h3>
      <ol className="funnel">
        {steps.map((step, index) => {
          const previous = index > 0 ? steps[index - 1].count : null;
          return (
            <li key={step.label}>
              <span className="funnel-label">{step.label}</span>
              <span className="funnel-value num">{formatNumber(step.count)}</span>
              <span className="ranked-track" aria-hidden="true">
                <span className="ranked-bar" style={{ width: `${(step.count / first) * 100}%` }} />
              </span>
              <span className="small muted num">
                {previous === null
                  ? COPY.audienceFunnelStart
                  : `${formatPercent(previous > 0 ? step.count / previous : 0)} ${COPY.audienceFunnelFromPrevious}`}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
