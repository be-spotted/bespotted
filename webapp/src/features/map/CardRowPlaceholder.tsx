// The card row's own box while its first cards load, so the list kept under
// it never shows through and nothing moves when the cards arrive. Card shaped;
// still while the map spinner already says that posts are loading.
export function CardRowPlaceholder({ label, still }: { label: string; still: boolean }) {
  return (
    <div className={`feed-cards card-row-placeholder${still ? " still" : ""}`} role="status" aria-label={label}>
      {[0, 1].map((index) => (
        <div key={index} className="feed-card" aria-hidden="true">
          <span className="post-skeleton-avatar" />
          <span className="post-skeleton-body">
            <span className="post-skeleton-line meta" />
            <span className="post-skeleton-line" />
            <span className="post-skeleton-line short" />
          </span>
        </div>
      ))}
    </div>
  );
}
