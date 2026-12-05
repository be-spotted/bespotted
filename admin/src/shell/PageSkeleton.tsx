import { COPY } from "../copy";

// Same shape as the static shell in index.html, so the first paint, the
// wait for Clerk and the access check, and a page's code arriving all look
// the same and only the real page replaces it.
export function PageSkeleton() {
  return (
    <>
      <header className="page-header">
        <div className="page-header-text">
          <h1><span className="skeleton skeleton-line skeleton-title" /></h1>
          <p className="muted small"><span className="skeleton skeleton-line skeleton-caption" /></p>
        </div>
      </header>
      <div className="list" role="status" aria-label={COPY.loading}>
        <div className="skeleton skeleton-row" />
        <div className="skeleton skeleton-row" />
        <div className="skeleton skeleton-row" />
      </div>
    </>
  );
}
