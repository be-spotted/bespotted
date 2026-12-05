import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { userErrorMessage } from "@shared/lib/api/ApiRequestError";

import { COPY } from "../copy";
import { GateLayout } from "../shell/GateLayout";
import { discardPageData, prefetchPageData, statusKey } from "../shell/pageData";
import { preloadPage } from "../shell/pageModules";
import type { PanelPage } from "../shell/pages";
import { BootFrame } from "../shell/PanelFrame";
import { PanelShell } from "../shell/PanelShell";
import { usePanelPage } from "../shell/usePanelPage";
import { Button } from "../ui/Button";
import { ErrorState } from "../ui/States";
import { useAdminClient, type AdminClient } from "./useAdminClient";

type Props = { userId: string; onSignOut: () => void };

function SignedInLine({ userId, onSignOut }: Props) {
  return (
    <div className="row">
      <span className="muted small">
        {COPY.signedInAs}: <code>{userId}</code>
      </span>
      <Button small variant="quiet" onClick={onSignOut}>{COPY.signOut}</Button>
    </div>
  );
}

// The page that was open at sign-in loads its code and first data next to
// the status check, so it draws once, whole, when the check passes.
function useFirstPageReady(page: PanelPage, client: AdminClient, userId: string) {
  const queryClient = useQueryClient();
  const [first] = useState(() => ({ page, client, userId }));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    const { page: firstPage, client: firstClient, userId: firstUser } = first;
    void Promise.allSettled([preloadPage(firstPage), prefetchPageData(firstPage, firstClient, firstUser, queryClient)]).then(
      () => live && setReady(true),
    );
    return () => {
      live = false;
    };
  }, [first, queryClient]);
  return ready;
}

// No page mounts before the status check confirms an operator; a non-admin
// sees "Brak dostępu" and whatever was fetched next to the check is dropped.
export function AccessGate({ userId, onSignOut }: Props) {
  const client = useAdminClient();
  const queryClient = useQueryClient();
  const page = usePanelPage();
  const status = useQuery({
    queryKey: statusKey(userId),
    queryFn: () => client.admin.status(),
    staleTime: Infinity,
  });
  const firstPageReady = useFirstPageReady(page, client, userId);
  const isAdmin = status.data?.isAdmin === true;
  const denied = status.isSuccess && !isAdmin;
  useEffect(() => {
    if (denied) discardPageData(queryClient);
  }, [denied, queryClient]);
  const line = <SignedInLine userId={userId} onSignOut={onSignOut} />;

  if (status.isPending || (isAdmin && !firstPageReady)) return <BootFrame />;
  if (status.isError) {
    return (
      <GateLayout>
        <ErrorState
          title={COPY.statusFailed}
          message={userErrorMessage(status.error, COPY.statusFailed)}
          retrying={status.isFetching}
          onRetry={() => void status.refetch()}
        />
        {line}
      </GateLayout>
    );
  }
  if (!isAdmin) {
    return (
      <GateLayout>
        <h1>{COPY.noAccessTitle}</h1>
        <p className="muted">{COPY.noAccessBody}</p>
        {line}
      </GateLayout>
    );
  }
  return (
    <PanelShell
      canBanAccounts={status.data.canBanAccounts === true}
      client={client}
      page={page}
      userId={userId}
      onSignOut={onSignOut}
    />
  );
}
