import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { PlaceHubOverride } from "@shared/features/map/placeHubs";
import type { PlaceHubsApi } from "@shared/lib/api/placeHubsApi";
import type { ApiRequest } from "@shared/lib/api/request";

import { COPY } from "../copy";
import { actionErrorText } from "../inbox/useItemActions";
import { hubChange, newHubInput, type HubDraft } from "./hubRules";
import { placeHubsKey, placeHubsQuery } from "./placeHubsQuery";

export function usePlaceHubs(placeHubs: PlaceHubsApi, request: ApiRequest, userId: string) {
  const queryClient = useQueryClient();
  const key = placeHubsKey(userId);
  const list = useQuery(placeHubsQuery(request, userId));
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (work: () => Promise<void>, savedText: string) => {
    if (pending) return false;
    setPending(true);
    setResult(null);
    try {
      await work();
      setResult({ ok: true, text: savedText });
      return true;
    } catch (error) {
      const text = actionErrorText(error);
      setResult({ ok: false, text: text === COPY.actionFailed ? COPY.placesSaveFailed : text });
      return false;
    } finally {
      setPending(false);
    }
  };

  const replace = (update: (rows: PlaceHubOverride[]) => PlaceHubOverride[]) =>
    queryClient.setQueryData<PlaceHubOverride[]>(key, (rows) => update(rows ?? []));

  return {
    list,
    pending,
    result,
    save: (draft: HubDraft) =>
      run(async () => {
        if (draft.id === null) {
          const created = await placeHubs.create(newHubInput(draft));
          replace((rows) => [...rows, created]);
        } else {
          const updated = await placeHubs.update(draft.id, hubChange(draft));
          replace((rows) => rows.map((row) => (row.id === updated.id ? updated : row)));
        }
      }, COPY.placesSaved),
    remove: (id: string) =>
      run(async () => {
        await placeHubs.remove(id);
        replace((rows) => rows.filter((row) => row.id !== id));
      }, COPY.placesDeleted),
  };
}

export type PlaceHubsState = ReturnType<typeof usePlaceHubs>;
