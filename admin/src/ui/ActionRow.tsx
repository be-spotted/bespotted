import type { ReactNode } from "react";

type Props = {
  children?: ReactNode;
  // Destructive actions sit apart at the end of the row.
  danger?: ReactNode;
};

export function ActionRow({ children, danger }: Props) {
  return (
    <div className="action-row">
      {children}
      {danger ? <div className="action-row-end">{danger}</div> : null}
    </div>
  );
}
