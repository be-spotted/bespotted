// The one count badge (docs/UI_GUIDELINES.md "Chips, tabs and badges"): the
// rail's Notifications and Messages, the phone avatar and any other count.
// Small, accent, "9+" above nine, ringed in the surface it sits on. Hidden
// from screen readers: the control it marks names the count itself.
export const badgeText = (count: number) => (count > 9 ? "9+" : String(count));

export function CountBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span className={`count-badge${className ? ` ${className}` : ""}`} aria-hidden="true">
      {badgeText(count)}
    </span>
  );
}
