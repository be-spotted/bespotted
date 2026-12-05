import { useEffect, useState } from "react";

// A quick load never shows it.
const SHOW_AFTER_MS = 400;

// A thin line under the feed header while a slow load runs behind the list.
export function FeedProgress({ active }: { active: boolean }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!active) {
      setVisible(false);
      return;
    }
    const timer = setTimeout(() => setVisible(true), SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [active]);
  return <div className={`feed-progress${visible ? " visible" : ""}`} aria-hidden="true" />;
}
