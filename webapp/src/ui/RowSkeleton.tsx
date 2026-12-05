// Loading placeholders in the shape of what will replace them, one per list
// kind: row (a person, a notification, a conversation: 40px avatar and two
// lines), reply (28px avatar and a bubble) and bubble (chat messages, which
// alternate sides).
export type RowSkeletonShape = "row" | "reply" | "bubble";

export function RowSkeleton({ label, shape, rows = 4 }: { label: string; shape: RowSkeletonShape; rows?: number }) {
  return (
    <div className={`row-skeleton-list shape-${shape}`} role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className={`row-skeleton${index % 2 ? " odd" : ""}`} aria-hidden="true">
          {shape === "bubble" ? null : <span className="skeleton-block row-skeleton-avatar" />}
          <span className="row-skeleton-body">
            <span className="skeleton-block row-skeleton-line meta" />
            <span className="skeleton-block row-skeleton-line" />
          </span>
        </div>
      ))}
    </div>
  );
}
