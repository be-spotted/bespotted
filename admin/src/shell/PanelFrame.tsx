import type { ReactNode } from "react";

import { PageSkeleton } from "./PageSkeleton";
import { AccountPlaceholder, TopBar } from "./TopBar";
import { usePanelPage } from "./usePanelPage";
import type { PanelPage } from "./pages";

type Props = { page: PanelPage; account: ReactNode; busy?: boolean; children: ReactNode };

export function PanelFrame({ page, account, busy, children }: Props) {
  return (
    <>
      <TopBar page={page} account={account} />
      <main className="page" aria-busy={busy || undefined}>{children}</main>
    </>
  );
}

// What shows from the first paint until the current page can draw: while
// Clerk loads, while the status check runs and while the first data arrives.
export function BootFrame() {
  const page = usePanelPage();
  return (
    <PanelFrame page={page} account={<AccountPlaceholder />} busy>
      <PageSkeleton />
    </PanelFrame>
  );
}
