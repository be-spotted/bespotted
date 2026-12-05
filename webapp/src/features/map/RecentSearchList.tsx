import { mdiClose, mdiHistory } from "@mdi/js";

import type { AppLanguage } from "@shared/app/types";
import { SEARCH_COPY } from "@shared/i18n/searchCopy";

import { MdiIcon } from "../../ui/MdiIcon";
import { IconButton } from "../../ui/controls";

// The focused, empty search: the searches run on this device, newest first,
// each removable, and one way to clear them all. A press keeps the focus in
// the field, as the suggestion rows do.
export function RecentSearchList({
  recent,
  highlight,
  language,
  onPick,
  onForget,
  onClear,
}: {
  recent: string[];
  highlight: number;
  language: AppLanguage;
  onPick: (query: string) => void;
  onForget: (query: string) => void;
  onClear: () => void;
}) {
  const copy = SEARCH_COPY[language];
  const keepFocus = (event: React.MouseEvent) => event.preventDefault();
  return (
    <div className="search-suggestion-panel recent-search-panel" onMouseDown={keepFocus}>
      <div className="recent-search-head">
        <span className="recent-search-title">{copy.recentTitle}</span>
        <button type="button" className="recent-search-clear" onClick={onClear}>
          {copy.recentClear}
        </button>
      </div>
      <ul className="search-suggestion-scroll recent-search-list" id="search-suggestions">
        {recent.map((query, index) => (
          <li key={query} className={`recent-search-row${index === highlight ? " highlighted" : ""}`}>
            <button
              type="button"
              id={`search-option-${index}`}
              className="search-suggestion-item recent-search-pick"
              onClick={() => onPick(query)}
            >
              <span className="search-suggestion-icon" aria-hidden="true">
                <MdiIcon path={mdiHistory} size={20} />
              </span>
              <span className="search-suggestion-text">
                <span className="search-suggestion-title one-line">{query}</span>
              </span>
            </button>
            <IconButton
              icon={mdiClose}
              size={18}
              tone="variant"
              label={copy.recentRemove(query)}
              className="recent-search-forget"
              onClick={() => onForget(query)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
