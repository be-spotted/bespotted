import { startTransition, useLayoutEffect, useRef, useState } from "react";

// The search field answers each key at once from its own state; the query
// the whole map screen renders from follows in a transition, which React
// interrupts for the next key. A change from outside (clear, Back to search)
// still replaces the text.
export function useSearchText(query: string, setQuery: (query: string) => void) {
  const [text, setText] = useState(query);
  // Values handed to the transition, in order. The committed query catches up
  // through them, possibly skipping some; anything else came from outside.
  // Read and changed only in handlers and at commit, never during a render
  // React may throw away.
  const sent = useRef<string[]>([]);
  const seen = useRef(query);
  useLayoutEffect(() => {
    if (query === seen.current) return;
    seen.current = query;
    const index = sent.current.indexOf(query);
    if (index >= 0) {
      sent.current = sent.current.slice(index + 1);
      return;
    }
    sent.current = [];
    setText(query);
  }, [query]);
  const change = (next: string) => {
    sent.current.push(next);
    setText(next);
    startTransition(() => setQuery(next));
  };
  return { text, change, synced: text === query };
}
