import { useCallback, useEffect, useRef, type RefObject } from "react";

// Runs work on an element after the browser's next layout and before that
// frame is painted: a fresh ResizeObserver observation is delivered there.
// Layout reads cost nothing then, where a layout effect would force a layout
// of the whole tree React just committed.
export function useAfterLayout(ref: RefObject<HTMLElement | null>) {
  const queue = useRef<(() => void)[]>([]);
  const observer = useRef<ResizeObserver | null>(null);
  useEffect(
    () => () => {
      observer.current?.disconnect();
      queue.current = [];
    },
    [],
  );
  return useCallback(
    (task: () => void) => {
      const element = ref.current;
      if (!element) return;
      queue.current.push(task);
      if (queue.current.length > 1) return;
      observer.current ??= new ResizeObserver(() => {
        observer.current?.disconnect();
        const tasks = queue.current;
        queue.current = [];
        for (const run of tasks) run();
      });
      observer.current.observe(element);
    },
    [ref],
  );
}
