import { COPY } from "../../copy";
import type { AudiencePanel, PanelGap } from "./audienceTypes";

const LINES: Record<PanelGap, string> = {
  empty: COPY.audienceGapEmpty,
  notCollected: COPY.audienceGapNotCollected,
  timeout: COPY.audienceGapTimeout,
  rateLimited: COPY.audienceGapRateLimited,
  error: COPY.audienceGapError,
};

// A panel that has nothing to draw says why in one line, in its own card.
export function GapCard({ title, gap, panel }: { title: string; gap: PanelGap; panel: AudiencePanel }) {
  const line = gap === "notCollected" && panel === "countries" ? COPY.audienceGapCountries : LINES[gap];
  return (
    <div className="card">
      <h3 className="chart-title">{title}</h3>
      <p className={gap === "empty" || gap === "notCollected" ? "small muted" : "small error"}>{line}</p>
    </div>
  );
}
