import { useRef } from "react";
import type { HTMLAttributes, KeyboardEvent } from "react";

// Text tabs with the 4px accent line under the current label. One style for
// the feeds (phone and wide), the profile, messages and group panel tabs.
// `fit` sizes each tab to its label (a row of feed names) instead of sharing
// the width; `compact` is the small label of the phone sheet's feed line. A
// tap on the current tab calls onSelect too.
export function Tabs<K extends string>({
  tabs,
  current,
  label,
  onSelect,
  fit = false,
  compact = false,
  className,
  rootProps,
}: {
  tabs: ReadonlyArray<{ key: K; label: string; title?: string }>;
  current: K | null;
  label: string;
  onSelect: (key: K) => void;
  fit?: boolean;
  compact?: boolean;
  className?: string;
  rootProps?: HTMLAttributes<HTMLDivElement>;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const currentIndex = tabs.findIndex((tab) => tab.key === current);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    rootProps?.onKeyDown?.(event);
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step || !tabs.length) return;
    event.preventDefault();
    const from = buttons.current.findIndex((button) => button === document.activeElement);
    const next = (Math.max(from, 0) + step + tabs.length) % tabs.length;
    buttons.current[next]?.focus();
    onSelect(tabs[next].key);
  };
  return (
    <div
      {...rootProps}
      className={`tabs${fit ? " fit" : ""}${compact ? " compact" : ""}${className ? ` ${className}` : ""}`}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {tabs.map((tab, index) => (
        <button
          key={tab.key}
          ref={(node) => {
            buttons.current[index] = node;
          }}
          type="button"
          role="tab"
          title={tab.title}
          aria-selected={tab.key === current}
          tabIndex={index === (currentIndex < 0 ? 0 : currentIndex) ? 0 : -1}
          className={`tab${tab.key === current ? " active" : ""}`}
          onClick={() => onSelect(tab.key)}
        >
          <span className="tab-label">{tab.label}</span>
        </button>
      ))}
    </div>
  );
}
