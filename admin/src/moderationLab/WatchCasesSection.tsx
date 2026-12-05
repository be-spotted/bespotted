import { useState } from "react";

import { userErrorMessage } from "@shared/lib/api/ApiRequestError";

import { ConfirmStep } from "../decision/ConfirmStep";
import { ActionRow } from "../ui/ActionRow";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Checkbox, TextField } from "../ui/Field";
import { SegmentedControl } from "../ui/SegmentedControl";
import { EmptyState, ErrorState, LoadingList } from "../ui/States";
import type { LabApi } from "./labApi";
import { LAB_COPY } from "./labCopy";
import type { LabStatus, WatchCase, WatchCaseInput } from "./labTypes";
import { useWatchCases, type useLabAction } from "./useLab";

type Props = { api: LabApi; userId: string; status: LabStatus; action: ReturnType<typeof useLabAction> };
type Editing = { id: string | null; input: WatchCaseInput };

const blank = (): WatchCaseInput => ({ text: "", expect: "stop", note: "", kind: "spot", anonymous: false });

function download(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/x-ndjson" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "watch_cases.jsonl";
  link.click();
  URL.revokeObjectURL(url);
}

export function WatchCasesSection({ api, userId, status, action }: Props) {
  const cases = useWatchCases(api, userId);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<WatchCase | null>(null);
  const list = cases.data ?? [];
  const save = () => {
    if (!editing) return;
    const work = editing.id ? () => api.updateWatchCase(editing.id ?? "", editing.input) : () => api.createWatchCase(editing.input);
    void action.run(work, LAB_COPY.saved).then((saved) => {
      if (saved) setEditing(null);
    });
  };

  return (
    <section className="card" aria-label={LAB_COPY.watch}>
      <div className="card-head">
        <h2>{LAB_COPY.watch}</h2>
        <span className="spacer" />
        <Checkbox
          label={LAB_COPY.watchSwitch}
          checked={status.settings.watchCasesEnabled}
          disabled={action.pending}
          onChange={(watchCasesEnabled) => void action.run(() => api.updateSettings({ watchCasesEnabled }), LAB_COPY.saved)}
        />
      </div>
      <p className="muted small">{LAB_COPY.watchHint}</p>
      <ActionRow>
        <Button small onClick={() => setEditing({ id: null, input: blank() })}>{LAB_COPY.newCase}</Button>
        <Button small disabled={list.length === 0 || action.pending} onClick={() => void action.run(async () => download(await api.exportWatchCases()), null)}>
          {LAB_COPY.export}
        </Button>
      </ActionRow>
      {editing ? <CaseForm editing={editing} pending={action.pending} onChange={setEditing} onSave={save} onCancel={() => setEditing(null)} /> : null}
      {deleting ? (
        <ConfirmStep
          title={LAB_COPY.deleteCaseTitle}
          body={LAB_COPY.deleteCaseBody}
          details={[deleting.text]}
          confirmLabel={LAB_COPY.remove}
          danger
          pending={action.pending}
          onBack={() => setDeleting(null)}
          onConfirm={() => void action.run(() => api.deleteWatchCase(deleting.id), LAB_COPY.saved).then(() => setDeleting(null))}
        />
      ) : null}
      {cases.isPending ? (
        <LoadingList rows={2} height={48} />
      ) : cases.isError ? (
        <ErrorState title={LAB_COPY.statusFailed} message={userErrorMessage(cases.error, LAB_COPY.statusFailed)} onRetry={() => void cases.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState title={LAB_COPY.watchEmpty} />
      ) : (
        <ul className="lab-cases">
          {list.map((item) => (
            <li key={item.id}>
              <div className="lab-case-main">
                <Badge tone={item.expect === "stop" ? "danger" : "accent"}>
                  {item.expect === "stop" ? LAB_COPY.expectStop : LAB_COPY.expectPublish}
                </Badge>
                <span className="lab-case-text">{item.text}</span>
              </div>
              <span className="muted small">
                {item.note} · {item.kind === "reply" ? LAB_COPY.kindReply : item.anonymous ? LAB_COPY.anonymous : LAB_COPY.signed} · v{item.revision}
              </span>
              <ActionRow>
                <Button small variant="quiet" onClick={() => setEditing({ id: item.id, input: { text: item.text, expect: item.expect, note: item.note, kind: item.kind, anonymous: item.anonymous } })}>
                  {LAB_COPY.edit}
                </Button>
                <Button small variant="quiet" onClick={() => setDeleting(item)}>{LAB_COPY.remove}</Button>
              </ActionRow>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type FormProps = { editing: Editing; pending: boolean; onChange: (next: Editing) => void; onSave: () => void; onCancel: () => void };

function CaseForm({ editing, pending, onChange, onSave, onCancel }: FormProps) {
  const set = (patch: Partial<WatchCaseInput>) => onChange({ ...editing, input: { ...editing.input, ...patch } });
  const { input } = editing;
  return (
    <div className="lab-add">
      <TextField label={LAB_COPY.text} value={input.text} counter={{ max: 280 }} onChange={(text) => set({ text })} />
      <SegmentedControl<"stop" | "publish">
        label={LAB_COPY.expect}
        value={input.expect}
        options={[{ value: "stop", label: LAB_COPY.expectStop }, { value: "publish", label: LAB_COPY.expectPublish }]}
        onChange={(expect) => set({ expect })}
      />
      <SegmentedControl<"spot" | "reply">
        label={LAB_COPY.kind}
        value={input.kind}
        options={[{ value: "spot", label: LAB_COPY.kindSpot }, { value: "reply", label: LAB_COPY.kindReply }]}
        onChange={(kind) => set({ kind, anonymous: kind === "spot" && input.anonymous })}
      />
      {input.kind === "spot" ? <Checkbox label={LAB_COPY.anonymous} checked={input.anonymous} onChange={(anonymous) => set({ anonymous })} /> : null}
      <TextField label={LAB_COPY.note} value={input.note} maxLength={300} onChange={(note) => set({ note })} />
      <ActionRow>
        <Button small onClick={onCancel}>{LAB_COPY.close}</Button>
        <Button small variant="primary" busy={pending} disabled={!input.text.trim() || !input.note.trim()} onClick={onSave}>
          {LAB_COPY.save}
        </Button>
      </ActionRow>
    </div>
  );
}
