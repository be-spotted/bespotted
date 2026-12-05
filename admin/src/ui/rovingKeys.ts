import type { KeyboardEvent } from "react";

// Arrow keys, Home and End move between the options of a radio group or a
// tab list; the caller selects and focuses the returned index.
export function rovingIndex(event: KeyboardEvent, index: number, count: number): number | null {
  switch (event.key) {
    case "ArrowRight":
    case "ArrowDown":
      return (index + 1) % count;
    case "ArrowLeft":
    case "ArrowUp":
      return (index - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

export function focusSibling(event: KeyboardEvent<HTMLElement>, selector: string, next: number) {
  event.preventDefault();
  const items = event.currentTarget.parentElement?.querySelectorAll<HTMLElement>(selector);
  items?.[next]?.focus();
}
