import type { ReactNode } from "react";
import { mdiChevronRight } from "@mdi/js";

import { MdiIcon } from "./MdiIcon";

// One row of a list of people or places: a leading picture, a bold title, a
// muted line under it, an optional third line, and one action on the right.
// The row opens its subject; the action is a separate control beside it.
export function ListRow({
  leading,
  title,
  subtitle,
  detail,
  openLabel,
  onOpen,
  action,
  chevron = false,
}: {
  leading?: ReactNode;
  title: string;
  subtitle?: string;
  detail?: string;
  openLabel?: string;
  onOpen: () => void;
  action?: ReactNode;
  /** The row opens another step: a chevron at its end. */
  chevron?: boolean;
}) {
  return (
    <div className="list-row">
      <button type="button" className="list-row-open" aria-label={openLabel} onClick={onOpen}>
        {leading ? <span className="list-row-leading">{leading}</span> : null}
        <span className="list-row-text">
          <span className="list-row-title one-line">{title}</span>
          {subtitle ? <span className="list-row-subtitle one-line">{subtitle}</span> : null}
          {detail ? <span className="list-row-detail">{detail}</span> : null}
        </span>
        {chevron ? (
          <span className="list-row-chevron">
            <MdiIcon path={mdiChevronRight} size={20} />
          </span>
        ) : null}
      </button>
      {action ? <span className="list-row-action">{action}</span> : null}
    </div>
  );
}
