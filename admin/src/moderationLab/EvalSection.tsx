import { useState } from "react";

import { userErrorMessage } from "@shared/lib/api/ApiRequestError";

import { ActionRow } from "../ui/ActionRow";
import { Button } from "../ui/Button";
import { EmptyState, ErrorState, LoadingList, Notice } from "../ui/States";
import { Table } from "../ui/Table";
import type { LabApi } from "./labApi";
import { LAB_COPY } from "./labCopy";
import { progressRatio, runIsLive, scoreText } from "./labModel";
import type { EvalRun, LabStatus } from "./labTypes";
import { RunDetailView } from "./RunDetailView";
import { useEvalRun, useEvalRuns, type useLabAction } from "./useLab";

type Props = { api: LabApi; userId: string; status: LabStatus; action: ReturnType<typeof useLabAction> };

const dateTime = new Intl.DateTimeFormat("pl-PL", { dateStyle: "short", timeStyle: "short" });
const when = (at: string) => dateTime.format(new Date(at));

export function EvalSection({ api, userId, status, action }: Props) {
  const runs = useEvalRuns(api, userId);
  const [picked, setPicked] = useState<string | null>(null);
  const list = runs.data ?? [];
  const live = list.find(runIsLive) ?? null;
  const shownId = picked ?? list.find((run) => run.status === "done")?.id ?? null;
  const shownLive = list.find((run) => run.id === shownId)?.status === "running";
  const detail = useEvalRun(api, userId, shownId, shownLive);
  const judgeOff = status.judge.configured && status.judge.paused;

  const start = (draft: boolean) => void action.run(async () => {
    const started = await api.startRun(draft);
    setPicked(null);
    return started;
  }, null);

  return (
    <section className="card" aria-label={LAB_COPY.eval}>
      <div className="card-head">
        <h2>{LAB_COPY.eval}</h2>
        <span className="spacer" />
        <ActionRow>
          <Button small busy={action.pending && !live} disabled={live !== null} onClick={() => start(false)}>{LAB_COPY.runEval}</Button>
          {status.notes.draft ? (
            <Button small disabled={live !== null || action.pending} onClick={() => start(true)}>{LAB_COPY.runDraftEval}</Button>
          ) : null}
        </ActionRow>
      </div>
      <p className="muted small">{LAB_COPY.evalHint}</p>
      {judgeOff ? <Notice>{LAB_COPY.judgeOfflineRun}</Notice> : null}
      {live ? <LiveRun run={live} onCancel={() => void action.run(() => api.cancelRun(live.id), null)} pending={action.pending} /> : null}
      {runs.isPending ? (
        <LoadingList rows={2} height={64} />
      ) : runs.isError ? (
        <ErrorState title={LAB_COPY.runFailed} message={userErrorMessage(runs.error, LAB_COPY.runFailed)} onRetry={() => void runs.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState title={LAB_COPY.noRuns} />
      ) : (
        <>
          {detail.data ? <RunDetailView run={detail.data} /> : detail.isPending && shownId ? <LoadingList rows={1} height={120} /> : null}
          <details className="disclosure">
            <summary>{LAB_COPY.history} ({list.length})</summary>
            <HistoryTable runs={list} shownId={shownId} onPick={setPicked} />
          </details>
        </>
      )}
    </section>
  );
}

function LiveRun({ run, onCancel, pending }: { run: EvalRun; onCancel: () => void; pending: boolean }) {
  return (
    <div className="lab-live" role="status">
      <progress max={1} value={progressRatio(run)} />
      <span className="small">{LAB_COPY.running(run.done, run.total)}{run.draftNotesId !== null ? ` · szkic #${run.draftNotesId}` : ""}</span>
      <Button small variant="quiet" disabled={pending} onClick={onCancel}>{LAB_COPY.cancel}</Button>
    </div>
  );
}

function HistoryTable({ runs, shownId, onPick }: { runs: EvalRun[]; shownId: string | null; onPick: (id: string) => void }) {
  return (
    <Table label={LAB_COPY.history}>
      <thead>
        <tr>
          <th scope="col">{LAB_COPY.started}</th>
          <th scope="col">Stan</th>
          <th scope="col" className="n">{LAB_COPY.score}</th>
          <th scope="col" className="n">{LAB_COPY.unjudged}</th>
          <th scope="col">{LAB_COPY.versions}</th>
          <th scope="col" />
        </tr>
      </thead>
      <tbody>
        {runs.map((run) => (
          <tr key={run.id} aria-current={run.id === shownId || undefined}>
            <th scope="row">{when(run.startedAt)}</th>
            <td>{run.status}</td>
            <td className="n">{run.summary ? scoreText(run.summary.total) : "-"}</td>
            <td className="n">{run.summary?.total.unjudged ?? "-"}</td>
            <td className="small">
              {run.versions.notesId === null ? "bez notatek" : `#${run.versions.notesId}`}
              {run.draftNotesId !== null ? `, szkic #${run.draftNotesId}` : ""}
            </td>
            <td className="actions-cell">
              {run.status !== "running" ? (
                <Button small variant="quiet" onClick={() => onPick(run.id)}>Pokaż</Button>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
