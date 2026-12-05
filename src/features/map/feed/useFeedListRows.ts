import { useCallback, useEffect, useRef, useState } from "react";

import { duration } from "../../../ui/tokens/webTokens";
import { changeRows, dropRows, type ListRows } from "./feedRows";

type Keyed = { id: string };

// A row that mounts this long after the change that brought it fades in;
// later it mounts because the reader scrolled to it, and shows at once.
const ENTER_WINDOW_MS = 600;

// A leaving row whose fade never ends (its cell unmounted mid-fade, or it was
// never drawn) goes after the fade (FeedRowMotion) and a margin.
export const LEAVE_DEADLINE_MS = duration.base + 250;

export type FeedListRowsInput<T extends Keyed> = {
  items: readonly T[];
  // Which list the rows are: another one starts over.
  listKey: string;
  // A row that left still shows to the reader, so it can fade out.
  fades: (item: T) => boolean;
  animate: boolean;
};

// The app list's rows with stable identity, as the web's useFeedRows: rows
// that stay keep their place, new rows fade in, rows that left fade out
// where the reader sees them and go at once elsewhere.
export function useFeedListRows<T extends Keyed>({ items, listKey, fades, animate }: FeedListRowsInput<T>) {
  const [state, setState] = useState<ListRows<T>>(() =>
    changeRows<T>(null, { key: listKey, items, fades, animate, now: Date.now() }),
  );
  let current = state;
  if (state.items !== items || state.key !== listKey) {
    current = changeRows(state, { key: listKey, items, fades, animate, now: Date.now() });
    setState(current);
  }
  const drop = useCallback((id: string) => {
    setState((value) => {
      const rows = dropRows(value.rows, new Set([id]));
      return rows === value.rows ? value : { ...value, rows };
    });
  }, []);
  const latest = useRef(current);
  latest.current = current;
  const enters = useCallback((id: string) => {
    const { entering, changedAt } = latest.current;
    return entering.has(id) && Date.now() - changedAt < ENTER_WINDOW_MS;
  }, []);

  const deadlines = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const leaving = new Set(current.rows.filter((row) => row.phase === "leaving").map((row) => row.id));
    for (const [id, timer] of deadlines.current) {
      if (leaving.has(id)) continue;
      clearTimeout(timer);
      deadlines.current.delete(id);
    }
    for (const id of leaving) {
      if (deadlines.current.has(id)) continue;
      deadlines.current.set(id, setTimeout(() => {
        deadlines.current.delete(id);
        drop(id);
      }, LEAVE_DEADLINE_MS));
    }
  }, [current.rows, drop]);
  useEffect(() => () => {
    for (const timer of deadlines.current.values()) clearTimeout(timer);
    deadlines.current.clear();
  }, []);

  return { rows: current.rows, scope: current.scope, enters, drop };
}
