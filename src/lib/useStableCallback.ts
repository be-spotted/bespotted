import { useCallback, useRef } from "react";

// An event handler with one identity for the life of the component that
// always runs the newest version. Screens compare props by identity, so a
// handler made again on every render would make them render again for
// nothing. Only for handlers: never for functions that draw something.
export function useStableCallback<A extends unknown[], R>(handler: (...args: A) => R): (...args: A) => R {
  const latest = useRef(handler);
  latest.current = handler;
  return useCallback((...args: A) => latest.current(...args), []);
}
