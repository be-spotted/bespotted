import type { ReactNode } from "react";

import { focusSibling, rovingIndex } from "./rovingKeys";

export type TabItem<T extends string> = { id: T; label: string; badge?: ReactNode };

type Props<T extends string> = {
  label: string;
  idPrefix: string;
  items: ReadonlyArray<TabItem<T>>;
  value: T;
  onChange: (value: T) => void;
};

export const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`;
export const panelId = (prefix: string, id: string) => `${prefix}-panel-${id}`;

export function Tabs<T extends string>({ label, idPrefix, items, value, onChange }: Props<T>) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((item, index) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            id={tabId(idPrefix, item.id)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId(idPrefix, item.id)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(event) => {
              const next = rovingIndex(event, index, items.length);
              if (next === null) return;
              onChange(items[next].id);
              focusSibling(event, '[role="tab"]', next);
            }}
          >
            {item.label}
            {item.badge}
          </button>
        );
      })}
    </div>
  );
}

type PanelProps = { idPrefix: string; id: string; children: ReactNode };

export function TabPanel({ idPrefix, id, children }: PanelProps) {
  return (
    <div className="tab-panel" role="tabpanel" id={panelId(idPrefix, id)} aria-labelledby={tabId(idPrefix, id)}>
      {children}
    </div>
  );
}
