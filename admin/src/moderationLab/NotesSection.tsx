import { useState } from "react";

import { ConfirmStep } from "../decision/ConfirmStep";
import { ActionRow } from "../ui/ActionRow";
import { Button } from "../ui/Button";
import { Checkbox } from "../ui/Field";
import type { LabApi } from "./labApi";
import { LAB_COPY } from "./labCopy";
import { draftRunFor, noteLines, scoreText } from "./labModel";
import type { LabStatus } from "./labTypes";
import { useEvalRun, useEvalRuns, type useLabAction } from "./useLab";

type Props = { api: LabApi; userId: string; status: LabStatus; action: ReturnType<typeof useLabAction> };
type Step = "edit" | "confirmActivate" | "confirmRestore" | null;

export function NotesSection({ api, userId, status, action }: Props) {
  const { active, draft, maxNotes, maxNoteChars } = status.notes;
  const runs = useEvalRuns(api, userId);
  const draftRun = draftRunFor(runs.data ?? [], draft?.id ?? null);
  const detail = useEvalRun(api, userId, draftRun?.id ?? null, false);
  const [step, setStep] = useState<Step>(null);
  const [lines, setLines] = useState<string[]>([]);

  const edit = () => {
    setLines([...(draft ?? active)?.lines ?? [], ""]);
    setStep("edit");
  };
  const save = () =>
    void action.run(() => api.saveDraft(noteLines(lines)), LAB_COPY.saved).then((saved) => saved && setStep(null));
  const regressions = detail.data?.draftRegressions ?? [];
  const unjudged = draftRun?.summary?.total.unjudged ?? 0;
  const activate = (confirm: boolean) => {
    if (!draftRun) return;
    void action.run(() => api.activateDraft(draftRun.id, confirm), LAB_COPY.saved).then((done) => {
      if (done) setStep(null);
    });
  };

  return (
    <section className="card" aria-label={LAB_COPY.notes}>
      <div className="card-head">
        <h2>{LAB_COPY.notes}</h2>
        <span className="spacer" />
        <Checkbox
          label={LAB_COPY.notesSwitch}
          checked={status.settings.notesEnabled}
          disabled={action.pending}
          onChange={(notesEnabled) => void action.run(() => api.updateSettings({ notesEnabled }), LAB_COPY.saved)}
        />
      </div>
      <p className="muted small">{LAB_COPY.notesHint}</p>
      <NoteList title={`${LAB_COPY.activeNotes}${active ? ` #${active.id}` : ""}`} lines={active?.lines ?? []} empty={LAB_COPY.noNotes} />
      {draft ? <NoteList title={`${LAB_COPY.draftNotes} #${draft.id}`} lines={draft.lines} empty={LAB_COPY.noNotes} /> : null}
      {step === "edit" ? (
        <div className="lab-notes-edit">
          {lines.map((line, index) => (
            <div key={index} className="lab-note-row">
              <input
                className="input"
                aria-label={`${LAB_COPY.notes} ${index + 1}`}
                value={line}
                maxLength={maxNoteChars}
                onChange={(event) => setLines((current) => current.map((value, at) => (at === index ? event.target.value : value)))}
              />
              <Button small variant="quiet" onClick={() => setLines((current) => current.filter((_, at) => at !== index))}>
                {LAB_COPY.remove}
              </Button>
            </div>
          ))}
          <ActionRow>
            <Button small disabled={lines.length >= maxNotes} onClick={() => setLines((current) => [...current, ""])}>{LAB_COPY.addNote}</Button>
            <Button small onClick={() => setStep(null)}>{LAB_COPY.close}</Button>
            <Button small variant="primary" busy={action.pending} onClick={save}>{LAB_COPY.saveDraft}</Button>
          </ActionRow>
        </div>
      ) : step === "confirmActivate" ? (
        <ConfirmStep
          title={LAB_COPY.activateConfirmTitle}
          body={unjudged > 0 && regressions.length === 0 ? LAB_COPY.activateUnjudged(unjudged) : LAB_COPY.activateConfirmBody}
          details={[
            ...regressions.map((item) => `${item.id}: ${item.text ?? ""}`),
            ...(unjudged > 0 && regressions.length > 0 ? [LAB_COPY.activateUnjudged(unjudged)] : []),
          ]}
          confirmLabel={LAB_COPY.activateAnyway}
          danger
          pending={action.pending}
          onBack={() => setStep(null)}
          onConfirm={() => activate(true)}
        />
      ) : step === "confirmRestore" ? (
        <ConfirmStep
          title={LAB_COPY.restoreTitle}
          body={LAB_COPY.restoreBody}
          details={[]}
          confirmLabel={LAB_COPY.restore}
          pending={action.pending}
          onBack={() => setStep(null)}
          onConfirm={() => void action.run(() => api.restoreNotes(), LAB_COPY.saved).then(() => setStep(null))}
        />
      ) : (
        <>
          {draft ? (
            <p className="muted small">
              {draftRun?.summary
                ? `${LAB_COPY.runDraftEval}: ${scoreText(draftRun.summary.total)}, ${LAB_COPY.activeNotes.toLowerCase()}: ${draftRun.summary.baseline ? scoreText(draftRun.summary.baseline) : "-"}, ${LAB_COPY.regressions.toLowerCase()}: ${draftRun.summary.regressions}`
                : LAB_COPY.activateNeedsRun}
            </p>
          ) : null}
          <ActionRow
            danger={active ? <Button small variant="danger" disabled={action.pending} onClick={() => setStep("confirmRestore")}>{LAB_COPY.restore}</Button> : null}
          >
            <Button small onClick={edit}>{LAB_COPY.edit}</Button>
            {draft ? (
              <>
                <Button small variant="quiet" disabled={action.pending} onClick={() => void action.run(() => api.discardDraft(), LAB_COPY.saved)}>
                  {LAB_COPY.discardDraft}
                </Button>
                <Button
                  small
                  variant="primary"
                  disabled={!draftRun || action.pending || detail.isPending}
                  onClick={() => (regressions.length > 0 || unjudged > 0 ? setStep("confirmActivate") : activate(false))}
                >
                  {LAB_COPY.activate}
                </Button>
              </>
            ) : null}
          </ActionRow>
        </>
      )}
    </section>
  );
}

function NoteList({ title, lines, empty }: { title: string; lines: string[]; empty: string }) {
  return (
    <div className="lab-note-list">
      <h3 className="small">{title}</h3>
      {lines.length === 0 ? <p className="muted small">{empty}</p> : (
        <ol>{lines.map((line) => <li key={line}>{line}</li>)}</ol>
      )}
    </div>
  );
}
