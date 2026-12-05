import { useEffect, useState } from "react";

import { pageFromHash, type PanelPage } from "./pages";

export function usePanelPage() {
  const [page, setPage] = useState<PanelPage>(() => pageFromHash(window.location.hash));
  useEffect(() => {
    const sync = () => setPage(pageFromHash(window.location.hash));
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  return page;
}
