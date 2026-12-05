import React from "react";

import type { BespottedApi } from "../../../lib/api/client";
import type { MessagePolicy } from "../../../lib/api/messagesApi";
import { Button } from "../../../ui/controls/Button";
import type { MessagesCopy } from "../../messages/messagesCopy";
import { useMessagePolicy } from "../../messages/useMessagePolicy";
import { Segmented } from "./Segmented";
import { SettingsGroup, SettingsNote, SettingsRow } from "./SettingsRows";

export type MessagePolicyRowContext = {
  api: BespottedApi;
  currentUserId: string;
  messagesAvailable: boolean;
  messagesCopy: MessagesCopy;
};

// webapp/src/features/messages/MessagePolicySetting.tsx: who may start a
// conversation with this account. No choice shows before the stored one is
// known, so the control never shows a guess.
export function MessagePolicyRow({ ctx }: { ctx: MessagePolicyRowContext }) {
  const copy = ctx.messagesCopy;
  const { failed, loaded, loadFailed, policy, reload, save } = useMessagePolicy(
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
          value={loaded ? policy : null}
          disabled={!loaded}
          options={[
            { id: "everyone", label: copy.policyEveryone },
            { id: "following", label: copy.policyFollowing },
            { id: "nobody", label: copy.policyNobody },
          ]}
          onChange={(id) => void save(id)}
        />
        {failed ? <SettingsNote tone="error">{copy.actionFailed}</SettingsNote> : null}
        {loadFailed ? (
          <>
            <SettingsNote tone="error">{copy.loadFailed}</SettingsNote>
            <Button size="compact" label={copy.retry} onPress={reload} style={{ alignSelf: "flex-start" }} />
          </>
        ) : null}
      </SettingsRow>
    </SettingsGroup>
  );
}
