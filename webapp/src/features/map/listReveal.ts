const SCROLL_CONTAINER = ".feed-content, .sheet-scroll";
const USER_INPUT = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

export const listOf = (row: HTMLElement) => row.closest<HTMLElement>(SCROLL_CONTAINER);

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Empty room after the last rows, so any row can reach the top of its list.
// It is only as tall as the scroll position needs: scrolling back up trims it
// from the bottom, out of sight, so nothing in view ever moves.
type RevealSpace = { extra: number; pending: number | null; row: HTMLElement | null };

const spaces = new WeakMap<HTMLElement, RevealSpace>();

const setExtra = (list: HTMLElement, space: RevealSpace, extra: number) => {
  if (extra === space.extra) return;
  space.extra = extra;
  list.classList.toggle("has-reveal-space", extra > 0);
  list.style.setProperty("--reveal-space", `${extra}px`);
};

// The room needed to hold the list at this scroll position.
const neededAt = (list: HTMLElement, space: RevealSpace, top: number) =>
  Math.max(0, Math.ceil(top + list.clientHeight - (list.scrollHeight - space.extra)));

const rowTop = (list: HTMLElement, row: HTMLElement) =>
  list.scrollTop + Math.round(row.getBoundingClientRect().top - list.getBoundingClientRect().top);

const aim = (list: HTMLElement, space: RevealSpace, row: HTMLElement) => {
  const top = rowTop(list, row);
  setExtra(list, space, Math.max(neededAt(list, space, list.scrollTop), neededAt(list, space, top)));
  space.pending = top;
  list.scrollTo({ top, behavior: reducedMotion() ? "auto" : "smooth" });
};

const spaceOf = (list: HTMLElement) => {
  const known = spaces.get(list);
  if (known) return known;
  const space: RevealSpace = { extra: 0, pending: null, row: null };
  spaces.set(list, space);
  list.addEventListener("scroll", () => {
    const { pending, row } = space;
    if (pending !== null && row?.isConnected) {
      // Photos above the row load while the list scrolls past them and push
      // it down, so the scroll follows the row instead of its first place.
      if (Math.abs(rowTop(list, row) - pending) > 1) aim(list, space, row);
      else if (Math.abs(list.scrollTop - pending) <= 1) space.pending = null;
    }
    const needed = neededAt(list, space, Math.max(list.scrollTop, space.pending ?? 0));
    if (needed < space.extra) setExtra(list, space, needed);
  }, { passive: true });
  const takeOver = () => {
    space.pending = null;
  };
  for (const type of USER_INPUT) list.addEventListener(type, takeOver, { passive: true });
  return space;
};

// Scrolls only the list that holds the row, never the panels around it. The
// row goes to the top of the list, so a hovered spot is always found there.
export const revealInList = (row: HTMLElement) => {
  const list = listOf(row);
  if (!list) return;
  const offset = Math.round(row.getBoundingClientRect().top - list.getBoundingClientRect().top);
  if (!offset) return;
  const space = spaceOf(list);
  space.row = row;
  aim(list, space, row);
};
