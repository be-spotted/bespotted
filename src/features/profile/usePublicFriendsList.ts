import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { BespottedApi } from "../../lib/api/client";
import type { PrivacySettings } from "../../lib/api/types";
import { queryKeys } from "../../lib/query/queryKeys";

// Whether others may see this account's friends and following lists: read
// once, saved on change.
export function usePublicFriendsList(api: BespottedApi, userId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const queryKey = queryKeys.privacy(userId);
  const settings = useQuery({
    queryKey,
    queryFn: ({ signal }) => api.users.privacy({ signal }),
    enabled,
  });
  const [failed, setFailed] = useState(false);

  const save = async (publicFriendsList: boolean) => {
    setFailed(false);
    const previous = queryClient.getQueryData<PrivacySettings>(queryKey);
    queryClient.setQueryData<PrivacySettings>(queryKey, { publicFriendsList });
    try {
      await api.users.savePrivacy({ publicFriendsList });
    } catch {
      // Show the last known value, then ask the server what is stored.
      queryClient.setQueryData(queryKey, previous);
      void queryClient.invalidateQueries({ queryKey });
      setFailed(true);
    }
  };

  return {
    failed,
    loaded: settings.isSuccess,
    loadFailed: settings.isError,
    reload: () => void settings.refetch(),
    publicFriendsList: settings.data?.publicFriendsList ?? true,
    save,
  };
}
