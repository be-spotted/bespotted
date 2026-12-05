import { Table } from "../ui/Table";
import { DECISION_LABELS, LAB_COPY, LAYER_LABELS, STATUS_LABELS } from "./labCopy";
import { diffText, durationText, scoreText } from "./labModel";
import type { CaseResult, EvalRunDetail, Tally } from "./labTypes";

export function RunDetailView({ run }: { run: EvalRunDetail }) {
  const summary = run.summary;
  const changes = diffText(run);
  const failures = run.notPassing.filter((item) => item.status === "fail");
  const unjudged = run.notPassing.filter((item) => item.status !== "fail");
  return (
    <div className="lab-run">
      {summary ? (
        <dl className="facts lab-facts">
          <div>
            <dt>{LAB_COPY.score}</dt>
            <dd className="lab-score-big">{scoreText(summary.total)}</dd>
          </div>
          <div>
            <dt>{LAB_COPY.unjudged} / {LAB_COPY.unavailable}</dt>
            <dd>{summary.total.unjudged} / {summary.total.unavailable}</dd>
          </div>
          <div>
            <dt>{LAB_COPY.duration}</dt>
            <dd>{durationText(summary.millis)}</dd>
          </div>
          <div>
            <dt>{LAB_COPY.versions}</dt>
            <dd>
              {run.versions.notesId === null ? LAB_COPY.notesUsed.none : `notatki #${run.versions.notesId}`}
              {run.draftNotesId !== null ? `, szkic #${run.draftNotesId}` : ""}, prompt {run.versions.promptDigest}, przypadki obserwowane: {run.versions.watchCases}
            </dd>
          </div>
          {summary.baseline ? (
            <div>
              <dt>{LAB_COPY.activeNotes}</dt>
              <dd>{scoreText(summary.baseline)}</dd>
            </div>
          ) : null}
          {changes ? (
            <div>
              <dt>{LAB_COPY.history}</dt>
              <dd>{changes}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {summary ? <TallyTable label={LAB_COPY.perFile} rows={summary.perFile} /> : null}
      {run.draftRegressions.length > 0 ? <CaseTable title={LAB_COPY.regressions} cases={run.draftRegressions} open /> : null}
      {run.diff && run.diff.newlyFailing.length > 0 ? <CaseTable title={LAB_COPY.newlyFailing} cases={run.diff.newlyFailing} open /> : null}
      {run.diff && run.diff.newlyPassing.length > 0 ? <CaseTable title={LAB_COPY.newlyPassing} cases={run.diff.newlyPassing} /> : null}
      {failures.length > 0 ? <CaseTable title={LAB_COPY.notPassing} cases={failures} /> : null}
      {unjudged.length > 0 ? <CaseTable title={`${LAB_COPY.unjudged} / ${LAB_COPY.unavailable}`} cases={unjudged} /> : null}
      {summary ? <TallyTable label={LAB_COPY.perCategory} rows={summary.perCategory} collapsed /> : null}
    </div>
  );
}

function TallyTable({ label, rows, collapsed }: { label: string; rows: Record<string, Tally>; collapsed?: boolean }) {
  const table = (
    <Table label={label}>
      <thead>
        <tr>
          <th scope="col">{label}</th>
          <th scope="col" className="n">{LAB_COPY.score}</th>
          <th scope="col" className="n">{STATUS_LABELS.fail}</th>
          <th scope="col" className="n">{LAB_COPY.unjudged}</th>
        </tr>
      </thead>
      <tbody>
        {Object.entries(rows).map(([name, tally]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td className="n">{scoreText(tally)}</td>
            <td className={tally.failed === 0 ? "n zero" : "n"}>{tally.failed}</td>
            <td className={tally.unjudged === 0 ? "n zero" : "n"}>{tally.unjudged}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
  return collapsed ? (
    <details className="disclosure">
      <summary>{label}</summary>
      {table}
    </details>
  ) : (
    table
  );
}

function CaseTable({ title, cases, open }: { title: string; cases: CaseResult[]; open?: boolean }) {
  return (
    <details className="disclosure" open={open}>
      <summary>
        {title} ({cases.length})
      </summary>
      <Table label={title}>
        <thead>
          <tr>
            <th scope="col">{LAB_COPY.colText}</th>
            <th scope="col">{LAB_COPY.colExpected}</th>
            <th scope="col">{LAB_COPY.colGot}</th>
            <th scope="col">{LAB_COPY.colLayer}</th>
            <th scope="col">{LAB_COPY.colJudge}</th>
          </tr>
        </thead>
        <tbody>
          {cases.map((item) => (
            <tr key={item.id}>
              <td className="lab-case-text">
                {item.text ?? "(usunięty)"}
                <span className="muted small"> {item.id}</span>
              </td>
              <td>{item.expect === "stop" ? LAB_COPY.expectStop : LAB_COPY.expectPublish}</td>
              <td>{DECISION_LABELS[item.decision]}</td>
              <td>{LAYER_LABELS[item.decidedBy]}</td>
              <td>{item.judge ?? "-"}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </details>
  );
}
