export function PostSkeleton({ label, rows = 5 }: { label: string; rows?: number }) {
  return (
    <div className="post-skeleton-list" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="post-skeleton" aria-hidden="true">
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
