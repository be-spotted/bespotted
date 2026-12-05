import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

// A relative path, not @shared: a node test loads this file without the alias.
import { dropRows, enteringIds, nextRows, type FeedRow } from "../../../../src/features/map/feed/feedRows";
import { anchoredScrollTop, pickAnchor, rowMoves, type RowBox } from "./feedScrollAnchor";
import { useSpotHoverStore } from "./spotHover";

type Keyed = { id: string };

const ROW_SELECTOR = ":scope > [data-row-id]";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const rowElements = (list: HTMLElement) => new Map(
  [...list.querySelectorAll<HTMLElement>(ROW_SELECTOR)].map((element) => [element.dataset.rowId ?? "", element]),
);

const boxesOf = (list: HTMLElement): RowBox[] => {
  const top = list.getBoundingClientRect().top;
  return [...list.querySelectorAll<HTMLElement>(ROW_SELECTOR)].map((element) => {
    const box = element.getBoundingClientRect();
    return { id: element.dataset.rowId ?? "", top: box.top - top, bottom: box.bottom - top };
  });
};

type Snapshot<T extends Keyed> = { rows: readonly FeedRow<T>[]; boxes: RowBox[]; scrollTop: number };

const motionOf = (list: HTMLElement) => {
  const style = getComputedStyle(list);
  return {
    duration: parseFloat(style.getPropertyValue("--bs-duration-base")) || 220,
    easing: style.getPropertyValue("--bs-ease").trim() || "ease",
  };
};

// The feed list's rows with stable identity: rows that stay keep their DOM,
// new rows grow in, rows that left fade out, and the row the reader is on
// stays where it is on screen. A row under the pointer or focused is held
// until it is let go.
export function useFeedRows<T extends Keyed>(items: readonly T[], listRef: RefObject<HTMLElement | null>) {
  const hover = useSpotHoverStore();
  const [released, setReleased] = useState(0);
  const heldId = (id: string) => {
    const current = hover?.get();
    if (current?.source === "feed" && current.id === id) return true;
    const focused = document.activeElement?.closest<HTMLElement>("[data-row-id]");
    return !!focused && focused.dataset.rowId === id && !!listRef.current?.contains(focused);
  };
  const [state, setState] = useState(() => ({
    items,
    released,
    rows: nextRows<T>([], items, () => false),
  }));
  const snapshot = useRef<Snapshot<T> | null>(null);
  if (state.items !== items || state.released !== released) {
    const rows = nextRows(state.rows, items, heldId);
    if (rows !== state.rows) {
      const list = listRef.current;
      snapshot.current ??= list
        ? { rows: state.rows, boxes: boxesOf(list), scrollTop: list.scrollTop }
        : null;
    }
    setState({ items, released, rows });
  }
  const { rows } = state;

  const drop = useCallback((ids: ReadonlySet<string>) => {
    setState((current) => ({ ...current, rows: dropRows(current.rows, ids) }));
  }, []);

  const animations = useRef(new Map<string, Animation>());
  useLayoutEffect(() => {
    const list = listRef.current;
    const before = snapshot.current;
    snapshot.current = null;
    for (const row of rows) {
      if (row.phase !== "leaving" && animations.current.get(row.id)?.id === "leave") {
        animations.current.get(row.id)?.cancel();
        animations.current.delete(row.id);
      }
    }
    // With no list on screen (the phone map state, a place's posts) or nothing
    // measured, a leaving row has no way out: drop it, or it stays as an inert
    // stale row once the list is back.
    if (!list || !before) {
      const stuck = rows.filter((row) => row.phase === "leaving" && animations.current.get(row.id)?.id !== "leave");
      if (stuck.length) drop(new Set(stuck.map((row) => row.id)));
      return;
    }
    const elements = rowElements(list);
    const stays = new Set(rows.filter((row) => row.phase !== "leaving").map((row) => row.id));
    const hovered = hover?.get();
    const focused = document.activeElement?.closest<HTMLElement>("[data-row-id]");
    const preferred =
      hovered?.source === "feed" ? hovered.id : focused && list.contains(focused) ? (focused.dataset.rowId ?? null) : null;
    const anchor = pickAnchor(before.boxes, { scrollTop: before.scrollTop, preferred, stays: (id) => stays.has(id) });
    const order = rows.map((row) => row.id);
    const anchorIndex = anchor ? order.indexOf(anchor.id) : -1;
    const aboveAnchor = (id: string) => anchorIndex >= 0 && order.indexOf(id) < anchorIndex;
    const animate = !reducedMotion();
    const { duration, easing } = motionOf(list);
    const viewport = list.clientHeight;
    const gone = new Set<string>();

    for (const row of rows) {
      const running = animations.current.get(row.id);
      if (row.phase !== "leaving" || running?.id === "leave") continue;
      running?.cancel();
      const element = elements.get(row.id);
      const box = before.boxes.find((each) => each.id === row.id);
      if (!element || !box || !animate || !rowMoves(box, viewport, aboveAnchor(row.id))) {
        if (element) element.style.display = "none";
        gone.add(row.id);
        continue;
      }
      const height = box.bottom - box.top;
      element.style.overflow = "hidden";
      const leave = element.animate(
        [{ height: `${height}px`, opacity: 1 }, { height: "0px", opacity: 0 }],
        { duration, easing, fill: "forwards" },
      );
      leave.id = "leave";
      animations.current.set(row.id, leave);
      leave.onfinish = () => {
        if (animations.current.get(row.id) === leave) animations.current.delete(row.id);
        drop(new Set([row.id]));
      };
      leave.oncancel = () => {
        if (animations.current.get(row.id) === leave) animations.current.delete(row.id);
        element.style.overflow = "";
      };
    }

    const listTop = list.getBoundingClientRect().top;
    for (const id of enteringIds(before.rows, rows)) {
      const element = elements.get(id);
      if (!element || !animate || aboveAnchor(id)) continue;
      const rect = element.getBoundingClientRect();
      const box = { id, top: rect.top - listTop, bottom: rect.bottom - listTop };
      if (!rowMoves(box, viewport, false)) continue;
      element.style.overflow = "hidden";
      const enter = element.animate(
        [{ height: "0px", opacity: 0 }, { height: `${rect.height}px`, opacity: 1 }],
        { duration, easing },
      );
      animations.current.set(id, enter);
      enter.onfinish = enter.oncancel = () => {
        if (animations.current.get(id) === enter) animations.current.delete(id);
        if (!animations.current.has(id)) element.style.overflow = "";
      };
    }

    if (anchor) {
      const element = elements.get(anchor.id);
      if (element) {
        const offsetNow = element.getBoundingClientRect().top - list.getBoundingClientRect().top;
        const top = anchoredScrollTop(list.scrollTop, anchor, offsetNow, list.scrollHeight - list.clientHeight);
        if (Math.abs(top - list.scrollTop) >= 1) list.scrollTop = top;
      }
    }
    if (gone.size) drop(gone);
  }, [drop, hover, listRef, rows]);

  // A held row goes once the pointer leaves it or focus moves away.
  const holding = rows.some((row) => row.phase === "held");
  useEffect(() => {
    if (!holding) return;
    const release = () => setReleased((value) => value + 1);
    // Focus moving inside the row also passes through focusout.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const releaseAfterFocus = () => {
      clearTimeout(timer);
      timer = setTimeout(release);
    };
    const list = listRef.current;
    const unsubscribe = hover?.subscribe(release);
    list?.addEventListener("focusout", releaseAfterFocus);
    return () => {
      clearTimeout(timer);
      unsubscribe?.();
      list?.removeEventListener("focusout", releaseAfterFocus);
    };
  }, [holding, hover, listRef]);

  useEffect(() => {
    const running = animations.current;
    return () => {
      for (const animation of running.values()) animation.cancel();
      running.clear();
    };
  }, []);

  return rows;
}
