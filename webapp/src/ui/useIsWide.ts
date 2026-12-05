import { useEffect, useState } from "react";

export const WIDE_QUERY = "(min-width: 900px)";

export function useIsWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(WIDE_QUERY);
    const handler = (event: MediaQueryListEvent) => setWide(event.matches);
    query.addEventListener("change", handler);
    return () => query.removeEventListener("change", handler);
  }, []);
  return wide;
}
