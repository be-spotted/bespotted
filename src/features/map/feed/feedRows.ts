type Keyed = { id: string };

// shown: in the list. held: gone from the list but under the pointer or
// focused, so it stays until it is let go. leaving: on its way out.
export type FeedRowPhase = "shown" | "held" | "leaving";

export type FeedRow<T extends Keyed> = { id: string; item: T; phase: FeedRowPhase };

const sameRows = <T extends Keyed>(left: readonly FeedRow<T>[], right: readonly FeedRow<T>[]) =>
  left.length === right.length &&
  left.every((row, index) => {
    const other = right[index];
    return row.id === other.id && row.item === other.item && row.phase === other.phase;
  });

// The rows to draw for a new list: its items in order, and the rows that left
// it kept where they were, held or on their way out.
export function nextRows<T extends Keyed>(
  previous: readonly FeedRow<T>[],
  items: readonly T[],
  held: (id: string) => boolean,
): readonly FeedRow<T>[] {
  const result: FeedRow<T>[] = items.map((item) => ({ id: item.id, item, phase: "shown" }));
  const present = new Set(items.map((item) => item.id));
  let after: string | null = null;
  for (const row of previous) {
    if (present.has(row.id)) {
      after = row.id;
      continue;
    }
    const phase: FeedRowPhase = row.phase !== "leaving" && held(row.id) ? "held" : "leaving";
    const index = after === null ? 0 : result.findIndex((each) => each.id === after) + 1;
    result.splice(index, 0, { id: row.id, item: row.item, phase });
    after = row.id;
  }
  return sameRows(result, previous) ? previous : result;
}

export function dropRows<T extends Keyed>(rows: readonly FeedRow<T>[], ids: ReadonlySet<string>) {
  const next = rows.filter((row) => row.phase !== "leaving" || !ids.has(row.id));
  return next.length === rows.length ? rows : next;
}

export const enteringIds = <T extends Keyed>(previous: readonly FeedRow<T>[], next: readonly FeedRow<T>[]) => {
  const before = new Set(previous.map((row) => row.id));
  return next.filter((row) => !before.has(row.id)).map((row) => row.id);
};

// A list's rows as last drawn: the feed they belong to and the rows new in
// the last change, which fade in when they mount soon after it. Each feed gets
// its own scope for the cell keys (cellKey).
export type ListRows<T extends Keyed> = {
  key: string;
  scope: number;
  items: readonly T[];
  rows: readonly FeedRow<T>[];
  entering: ReadonlySet<string>;
  changedAt: number;
};

const NONE: ReadonlySet<string> = new Set();

// A post in both feeds gets a new cell on a switch. With the same key,
// maintainVisibleContentPosition takes the posts above it as prepended and
// shifts the list to keep it in place.
export const cellKey = (scope: number, id: string) => `${scope}:${id}`;

const reuseRows = <T extends Keyed>(previous: readonly FeedRow<T>[], next: readonly FeedRow<T>[]) => {
  const byId = new Map(previous.map((row) => [row.id, row]));
  return next.map((row) => {
    const old = byId.get(row.id);
    return old && old.item === row.item && old.phase === row.phase ? old : row;
  });
};

// The rows for a new list. Another feed starts over with no motion. Inside
// one feed a row that left stays to fade out only where the reader sees it
// (fades), and new rows fade in only when motion is on (animate).
export function changeRows<T extends Keyed>(
  previous: ListRows<T> | null,
  input: { key: string; items: readonly T[]; fades: (item: T) => boolean; animate: boolean; now: number },
): ListRows<T> {
  const { key, items, fades, animate, now } = input;
  if (!previous || previous.key !== key) {
    const scope = previous ? previous.scope + 1 : 0;
    return { key, scope, items, rows: nextRows<T>([], items, () => false), entering: NONE, changedAt: now };
  }
  const next = nextRows(previous.rows, items, () => false);
  if (next === previous.rows) return { ...previous, items };
  const gone = new Set(next.filter((row) => row.phase === "leaving" && !(animate && fades(row.item))).map((row) => row.id));
  const rows = reuseRows(previous.rows, dropRows(next, gone));
  const entering = animate ? new Set(enteringIds(previous.rows, rows)) : NONE;
  return { key, scope: previous.scope, items, rows, entering, changedAt: now };
}
