import { useInsertionEffect, useRef } from "react";

// How a section uses each field of its context. A value shows in what the
// section draws, so a new one draws it again. A handler only runs after a tap
// or a map event: the section keeps one function that calls the newest.
export type SectionFields<Context> = { readonly [Key in keyof Required<Context>]: "value" | "handler" };

type AnyFunction = (...args: unknown[]) => unknown;

// The map screen rebuilds its context and its handlers on every render. This
// keeps one context object for a section until a value it draws changes, so a
// memoized section stays out of renders that do not concern it. While
// `frozen`, such as under an opaque layer, it keeps the context it had.
// `overrides` hold the fields the section gets another value of.
export function useSectionContext<Context extends object>(
  source: Context,
  fields: SectionFields<Context>,
  { frozen = false, overrides }: { frozen?: boolean; overrides?: Partial<Context> } = {},
): Context {
  const latest = useRef(source);
  useInsertionEffect(() => {
    latest.current = source;
  });
  const handlers = useRef(new Map<keyof Context, AnyFunction>());
  const held = useRef<Context | null>(null);
  if (frozen && held.current) return held.current;

  const next = {} as Context;
  let same = held.current !== null;
  for (const key of Object.keys(fields) as (keyof Context)[]) {
    let value = overrides && key in overrides ? (overrides[key] as Context[keyof Context]) : source[key];
    if (fields[key] === "handler" && typeof value === "function") {
      let stable = handlers.current.get(key);
      if (!stable) {
        stable = (...args) => (latest.current[key] as AnyFunction)(...args);
        handlers.current.set(key, stable);
      }
      value = stable as Context[keyof Context];
    }
    next[key] = value;
    if (same && !Object.is(value, held.current?.[key])) same = false;
  }
  if (!same || !held.current) held.current = next;
  return held.current;
}
