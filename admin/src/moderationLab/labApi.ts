import { ApiRequestError } from "@shared/lib/api/ApiRequestError";
import { jsonBody, readJson, segment, type ApiRequest } from "@shared/lib/api/request";

import type {
  DryRunInput,
  DryRunResult,
  EvalRun,
  EvalRunDetail,
  LabSettings,
  LabStatus,
  NotesVersion,
  WatchCase,
  WatchCaseInput,
} from "./labTypes";

const BASE = "/api/admin/moderation/lab";
// The dry run waits for the guard and the judge like a real post does.
const DRY_RUN_TIMEOUT_MS = 60_000;

type Items<T> = { items: T[] };

/** `null` when the server predates the lab: the page then says so. */
async function readStatus(request: ApiRequest): Promise<LabStatus | null> {
  try {
    return await readJson<LabStatus>(await request(`${BASE}/status`));
  } catch (error) {
    if (error instanceof ApiRequestError && (error.status === 404 || error.status === 405)) return null;
    throw error;
  }
}

export function createLabApi(request: ApiRequest) {
  const send = async <T>(path: string, init: RequestInit): Promise<T> => readJson<T>(await request(`${BASE}${path}`, init));
  const sendEmpty = async (path: string, init: RequestInit) => {
    await request(`${BASE}${path}`, init);
  };
  return {
    status: () => readStatus(request),
    dryRun: async (input: DryRunInput) => {
      const body = {
        kind: input.kind,
        anonymous: input.kind === "spot" && input.anonymous,
        text: input.text,
        topics: input.kind === "spot" ? input.topics : "",
        meetupAt: input.kind === "spot" && input.meetupAt.trim() ? input.meetupAt : null,
        useDraftNotes: input.useDraftNotes,
      };
      const response = await request(`${BASE}/dry-run`, jsonBody("POST", body), { timeoutMs: DRY_RUN_TIMEOUT_MS });
      return readJson<DryRunResult>(response);
    },
    runs: async () => (await send<Items<EvalRun>>("/eval/runs", { method: "GET" })).items,
    run: (id: string) => send<EvalRunDetail>(`/eval/runs/${segment(id)}`, { method: "GET" }),
    startRun: (draft: boolean) => send<{ id: string }>("/eval/runs", jsonBody("POST", { draft })),
    cancelRun: (id: string) => sendEmpty(`/eval/runs/${segment(id)}/cancel`, { method: "POST" }),
    watchCases: async () => (await send<Items<WatchCase>>("/watch-cases", { method: "GET" })).items,
    createWatchCase: (input: WatchCaseInput) => send<WatchCase>("/watch-cases", jsonBody("POST", input)),
    updateWatchCase: (id: string, input: WatchCaseInput) =>
      send<WatchCase>(`/watch-cases/${segment(id)}`, jsonBody("PATCH", input)),
    deleteWatchCase: (id: string) => sendEmpty(`/watch-cases/${segment(id)}`, { method: "DELETE" }),
    exportWatchCases: async () => (await request(`${BASE}/watch-cases/export`)).text(),
    notesVersions: async () => (await send<Items<NotesVersion>>("/notes", { method: "GET" })).items,
    saveDraft: (lines: string[]) => send<NotesVersion>("/notes/draft", jsonBody("PUT", { lines })),
    discardDraft: () => sendEmpty("/notes/draft", { method: "DELETE" }),
    activateDraft: (runId: string, confirmRegressions: boolean) =>
      send<NotesVersion>("/notes/activate", jsonBody("POST", { runId, confirmRegressions })),
    restoreNotes: () => send<{ active: NotesVersion | null }>("/notes/restore", { method: "POST" }),
    updateSettings: (change: Partial<Pick<LabSettings, "notesEnabled" | "watchCasesEnabled">>) =>
      send<LabSettings>("/settings", jsonBody("PUT", change)),
  };
}

export type LabApi = ReturnType<typeof createLabApi>;
