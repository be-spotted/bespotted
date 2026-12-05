import type { AdminClient } from "../auth/useAdminClient";
import { AccountMenu } from "./AccountMenu";
import { PageBoundary } from "./PageBoundary";
import { DirectActionsPage, HubPage, InboxPage, ModerationLabPage, PlacesPage, StatsPage } from "./pageModules";
import type { PanelPage } from "./pages";
import { PanelFrame } from "./PanelFrame";

type Props = {
  canBanAccounts: boolean;
  client: AdminClient;
  page: PanelPage;
  userId: string;
  onSignOut: () => void;
};

// Mounted only after the status check confirmed an operator, so no page here
// draws anything for a non-admin account.
export function PanelShell({ canBanAccounts, client, page, userId, onSignOut }: Props) {
  return (
    <PanelFrame page={page} account={<AccountMenu userId={userId} onSignOut={onSignOut} />}>
      <PageBoundary key={page}>
        {page === "inbox" ? (
          <InboxPage canBanAccounts={canBanAccounts} client={client} userId={userId} />
        ) : page === "stats" ? (
          <StatsPage admin={client.admin} userId={userId} />
        ) : page === "actions" ? (
          <DirectActionsPage canBanAccounts={canBanAccounts} client={client} userId={userId} />
        ) : page === "lab" ? (
          <ModerationLabPage request={client.request} userId={userId} />
        ) : page === "hub" ? (
          <HubPage admin={client.admin} userId={userId} />
        ) : (
          <PlacesPage placeHubs={client.placeHubs} request={client.request} userId={userId} />
        )}
      </PageBoundary>
    </PanelFrame>
  );
}
