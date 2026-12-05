import { COPY } from "../copy";
import { formatNumber, formatPercent, formatSigned } from "../format";
import { StatTile } from "../ui/StatTile";
import { answeredShare, compare, type Comparison, type StatsView } from "./statsModel";

const ARROW = { up: "↑", down: "↓" } as const;

type DeltaProps = {
  comparison: Comparison;
  range: number;
  format?: (value: number) => string;
  unit?: string;
  noneText?: string;
};

export function Delta({ comparison, range, format = formatNumber, unit = "", noneText = COPY.statsNoCompare }: DeltaProps) {
  const base = `${COPY.statsVsPrevious} ${range} ${COPY.statsDaysWord}`;
  if (comparison.kind === "none") return <span className="delta delta-none">{noneText}</span>;
  if (comparison.kind === "flat") {
    return <span className="delta delta-flat">{COPY.statsFlat} <span className="delta-base">{base}</span></span>;
  }
  if (comparison.kind === "fromZero") {
    return (
      <span className="delta delta-flat">
        {formatSigned(comparison.diff, format)}{unit} <span className="delta-base">{COPY.statsFromZero}</span>
      </span>
    );
  }
  const percent = unit ? "" : ` (${formatSigned(Math.round(comparison.ratio * 100))}%)`;
  return (
    <span className={`delta delta-${comparison.kind}`}>
      <span aria-hidden="true">{ARROW[comparison.kind]}</span>
      {formatSigned(comparison.diff, format)}{unit}{percent}
      <span className="delta-base">{base}</span>
    </span>
  );
}

const percentPoints = (value: number) => formatNumber(Math.round(value * 100));

export function StatTiles({ view }: { view: StatsView }) {
  const { current, previous, range } = view;
  const prev = (key: keyof typeof current) => (previous ? previous[key] : null);
  const share = answeredShare(current);
  const previousShare = previous ? answeredShare(previous) : null;
  const shareComparison: Comparison =
    share === null || previousShare === null ? { kind: "none" } : compare(share, previousShare);
  return (
    <div className="tiles">
      <StatTile
        emphasis
        label={COPY.statsAnsweredShare}
        value={share === null ? "-" : formatPercent(share)}
        delta={share === null ? undefined : (
            <Delta
              comparison={shareComparison}
              range={range}
              format={percentPoints}
              unit=" pp"
              noneText={previous ? COPY.statsPrevNoPosts : COPY.statsNoCompare}
            />
          )}
        detail={
          share === null
            ? COPY.statsNoPosts
            : `${formatNumber(current.postsAnsweredInDay)} ${COPY.statsOf} ${formatNumber(current.posts)} ${COPY.statsPostsWord}`
        }
      />
      <StatTile
        label={COPY.statsAccounts}
        value={formatNumber(view.accounts)}
        delta={<Delta comparison={compare(view.accounts, view.accounts - current.newAccounts)} range={range} />}
        detail={COPY.statsAccountsDetail}
      />
      <StatTile
        label={COPY.statsNewAccounts}
        value={formatNumber(current.newAccounts)}
        delta={<Delta comparison={compare(current.newAccounts, prev("newAccounts"))} range={range} />}
      />
      <StatTile
        label={COPY.statsActive7}
        value={formatNumber(view.activeLast7Days)}
        detail={COPY.statsNowOnly}
      />
      <StatTile
        label={COPY.statsPosts}
        value={formatNumber(current.posts)}
        delta={<Delta comparison={compare(current.posts, prev("posts"))} range={range} />}
      />
      <StatTile
        label={COPY.statsReplies}
        value={formatNumber(current.replies)}
        delta={<Delta comparison={compare(current.replies, prev("replies"))} range={range} />}
      />
    </div>
  );
}
