import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import type { ApiRequest } from "@shared/lib/api/request";

import { actionErrorText } from "../inbox/useItemActions";
import { createLabApi, type LabApi } from "./labApi";
import { runIsLive } from "./labModel";

const POLL_MS = 3_000;

export const labKey = (userId: string, ...rest: (string | number)[]) => ["moderationLab", userId, ...rest] as const;

export function useLabApi(request: ApiRequest): LabApi {
  return useMemo(() => createLabApi(request), [request]);
}

export function useLabStatus(api: LabApi, userId: string) {
  return useQuery({ queryKey: labKey(userId, "status"), queryFn: api.status, staleTime: 0 });
}

export function useEvalRuns(api: LabApi, userId: string) {
  return useQuery({
    queryKey: labKey(userId, "runs"),
    queryFn: api.runs,
    staleTime: 0,
    refetchInterval: (query) => (query.state.data?.some(runIsLive) ? POLL_MS : false),
  });
}

export function useEvalRun(api: LabApi, userId: string, id: string | null, live: boolean) {
  return useQuery({
    queryKey: labKey(userId, "run", id ?? ""),
    queryFn: () => api.run(id ?? ""),
    enabled: id !== null,
    staleTime: live ? 0 : 60_000,
    refetchInterval: live ? POLL_MS : false,
  });
}

export function useWatchCases(api: LabApi, userId: string) {
  return useQuery({ queryKey: labKey(userId, "watch"), queryFn: api.watchCases, staleTime: 0 });
}

export type ActionResult = { ok: boolean; text: string } | null;

/** One write at a time, with its outcome, then a reload of the lab's data. */
export function useLabAction(userId: string) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ActionResult>(null);
  const run = async <T>(work: () => Promise<T>, doneText: string | null): Promise<T | null> => {
    if (pending) return null;
    setPending(true);
    setResult(null);
    try {
      const value = await work();
      if (doneText) setResult({ ok: true, text: doneText });
      return value;
    } catch (error) {
      setResult({ ok: false, text: actionErrorText(error) });
      return null;
    } finally {
      setPending(false);
      void queryClient.invalidateQueries({ queryKey: labKey(userId) });
    }
  };
  return { pending, result, run, clear: () => setResult(null) };
}
