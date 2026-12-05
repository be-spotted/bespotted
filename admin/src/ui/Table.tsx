import type { ReactNode } from "react";

type Props = { label: string; children: ReactNode };

// The frame scrolls sideways on its own, so a wide table never widens the page.
export function Table({ label, children }: Props) {
  return (
    <div className="table-frame" role="region" aria-label={label} tabIndex={0}>
      <table className="table">{children}</table>
    </div>
  );
}
