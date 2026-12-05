import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { BespottedApi } from "../../lib/api/client";
import type { MessagePolicy } from "../../lib/api/messagesApi";
import { queryKeys } from "../../lib/query/queryKeys";

// Who may start a conversation with this account: read once, saved on change.
export function useMessagePolicy(api: BespottedApi, userId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const queryKey = [...queryKeys.messages(userId), "settings"];
  const settings = useQuery({
    queryKey,
    queryFn: ({ signal }) => api.messages.settings({ signal }),
    enabled,
  });
  const [failed, setFailed] = useState(false);

  const save = async (messagePolicy: MessagePolicy) => {
    setFailed(false);
    queryClient.setQueryData(queryKey, { messagePolicy });
    try {
      await api.messages.saveSettings(messagePolicy);
    } catch {
      // Ask the server what is stored: the choice shown must not be a guess.
      void queryClient.invalidateQueries({ queryKey });
      setFailed(true);
    }
  };

  return {
    failed,
    // Nothing is shown as chosen, or can be changed, before the stored value is known.
    loaded: settings.isSuccess,
    loadFailed: settings.isError,
    reload: () => void settings.refetch(),
    policy: settings.data?.messagePolicy ?? ("everyone" as MessagePolicy),
    save,
  };
}
