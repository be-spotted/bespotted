import { useQuery } from "@tanstack/react-query";

import type { AdminClient } from "../auth/useAdminClient";
import { loadTarget } from "./loadTarget";
import type { ParsedTarget } from "./targetInput";

export type { LoadedTarget } from "./loadTarget";

export const directTargetKey = (userId: string) => ["direct-target", userId] as const;

export function useDirectTarget(client: AdminClient, userId: string, target: ParsedTarget | null) {
  return useQuery({
    queryKey: [...directTargetKey(userId), target?.targetType, target?.targetId],
    queryFn: () => loadTarget(client, target as ParsedTarget),
    enabled: target !== null,
  });
}
