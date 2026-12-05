import { MdiIcon } from "./MdiIcon";
import { Button } from "./controls";

// What a list or panel says when it has nothing, or when loading it failed:
// an optional icon, one title line, one short hint and at most one action.
// className lets a surface place it (the phone feed gives it a fixed height).
export function EmptyState({
  title,
  hint,
  icon,
  action,
  error = false,
  className,
}: {
  title: string;
  hint?: string;
  icon?: string;
  action?: { label: string; onClick: () => void };
  error?: boolean;
  className?: string;
}) {
  return (
    <div className={`empty-state${className ? ` ${className}` : ""}`} role={error ? "alert" : undefined}>
      {icon ? (
        <span className="empty-state-icon" aria-hidden="true">
          <MdiIcon path={icon} size={28} />
        </span>
      ) : null}
      <span className="empty-state-text">
        <span className="empty-state-title">{title}</span>
        {hint ? <span className="empty-state-hint">{hint}</span> : null}
      </span>
      {action ? (
        <Button mode="outlined" className="pill-button" onClick={action.onClick}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}
