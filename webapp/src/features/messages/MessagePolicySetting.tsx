import { useMessagePolicy } from "@shared/features/messages/useMessagePolicy";
import type { MessagePolicy } from "@shared/lib/api/messagesApi";

import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { Segmented, SettingsGroup, SettingsRow } from "../settings/SettingsRows";

// Who may start a conversation with this account.
export function MessagePolicySetting({ ctx }: { ctx: MapCtx }) {
  const copy = ctx.messagesCopy;
  const { failed, policy, save } = useMessagePolicy(
    ctx.api,
    ctx.currentUserId,
    ctx.messagesAvailable,
  );
  if (!ctx.messagesAvailable) return null;
  return (
    <SettingsGroup title={copy.title}>
      <SettingsRow title={copy.policyTitle} description={copy.policyHelp}>
        <Segmented<MessagePolicy>
          label={copy.policyTitle}
          value={policy}
          options={[
            { id: "everyone", label: copy.policyEveryone },
            { id: "following", label: copy.policyFollowing },
            { id: "nobody", label: copy.policyNobody },
          ]}
          onChange={(id) => void save(id)}
        />
        {failed ? (
          <p className="inline-error" role="alert">
            {copy.actionFailed}
          </p>
        ) : null}
      </SettingsRow>
    </SettingsGroup>
  );
}
