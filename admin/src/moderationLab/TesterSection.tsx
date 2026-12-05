import { useId, useState } from "react";

import { ActionRow } from "../ui/ActionRow";
import { Button } from "../ui/Button";
import { Checkbox, TextField } from "../ui/Field";
import { SegmentedControl } from "../ui/SegmentedControl";
import { Notice } from "../ui/States";
import { DryRunView } from "./DryRunView";
import type { LabApi } from "./labApi";
import { LAB_COPY } from "./labCopy";
import type { DryRunInput, DryRunResult, SubmissionKind } from "./labTypes";
import type { useLabAction } from "./useLab";

type Props = { api: LabApi; hasDraft: boolean; action: ReturnType<typeof useLabAction> };

const EMPTY: DryRunInput = { kind: "spot", anonymous: false, text: "", topics: "", meetupAt: "", useDraftNotes: false };

// The text and the answer live only in this component's state: nothing is
// kept in browser storage or sent anywhere but the dry run.
export function TesterSection({ api, hasDraft, action }: Props) {
  const textId = useId();
  const [input, setInput] = useState<DryRunInput>(EMPTY);
  const [result, setResult] = useState<DryRunResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<"stop" | "publish" | null>(null);
  const [note, setNote] = useState("");
  const change = (patch: Partial<DryRunInput>) => setInput((current) => ({ ...current, ...patch }));

  const check = async () => {
    if (!input.text.trim() || checking) return;
    setChecking(true);
    setError(null);
    setAdding(null);
    try {
      setResult(await api.dryRun({ ...input, useDraftNotes: input.useDraftNotes && hasDraft }));
    } catch (failure) {
      setResult(null);
      setError(failure instanceof Error && failure.message ? failure.message : LAB_COPY.checkFailed);
    } finally {
      setChecking(false);
    }
  };
  const addCase = async () => {
    if (!adding || !note.trim()) return;
    const saved = await action.run(
      () => api.createWatchCase({ text: input.text, expect: adding, note, kind: input.kind, anonymous: input.anonymous }),
      LAB_COPY.added,
    );
    if (saved) {
      setAdding(null);
      setNote("");
    }
  };

  return (
    <section className="card lab-tester" aria-label={LAB_COPY.tester}>
      <div className="card-head">
        <h2>{LAB_COPY.tester}</h2>
      </div>
      <p className="muted small">{LAB_COPY.testerHint}</p>
      <div className="lab-tester-grid">
        <form
          className="lab-form"
          onSubmit={(event) => {
            event.preventDefault();
            void check();
          }}
        >
          <div className="field">
            <label className="field-label" htmlFor={textId}>{LAB_COPY.text}</label>
            <textarea
              id={textId}
              className="input lab-textarea"
              rows={5}
              maxLength={1000}
              value={input.text}
              onChange={(event) => change({ text: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) void check();
              }}
            />
            <span className="field-help"><span /><span className="num">{input.text.length}/280</span></span>
          </div>
          <SegmentedControl<SubmissionKind>
            label={LAB_COPY.kind}
            value={input.kind}
            options={[{ value: "spot", label: LAB_COPY.kindSpot }, { value: "reply", label: LAB_COPY.kindReply }]}
            onChange={(kind) => change({ kind })}
          />
          {input.kind === "spot" ? (
            <>
              <SegmentedControl<"signed" | "anonymous">
                label={LAB_COPY.author}
                value={input.anonymous ? "anonymous" : "signed"}
                options={[{ value: "signed", label: LAB_COPY.signed }, { value: "anonymous", label: LAB_COPY.anonymous }]}
                onChange={(value) => change({ anonymous: value === "anonymous" })}
              />
              <TextField label={LAB_COPY.topics} value={input.topics} maxLength={200} onChange={(topics) => change({ topics })} />
              <TextField label={LAB_COPY.meetupAt} value={input.meetupAt} maxLength={200} onChange={(meetupAt) => change({ meetupAt })} />
            </>
          ) : null}
          {hasDraft ? (
            <Checkbox label={LAB_COPY.useDraft} checked={input.useDraftNotes} onChange={(useDraftNotes) => change({ useDraftNotes })} />
          ) : null}
          <ActionRow>
            <Button type="submit" variant="primary" busy={checking} disabled={!input.text.trim()}>{LAB_COPY.check}</Button>
          </ActionRow>
        </form>
        <div className="lab-tester-out">
          {error ? <Notice tone="error">{error}</Notice> : null}
          {result ? (
            <>
              <DryRunView result={result} />
              <ActionRow>
                <Button small onClick={() => setAdding("stop")}>{LAB_COPY.addStop}</Button>
                <Button small onClick={() => setAdding("publish")}>{LAB_COPY.addPublish}</Button>
              </ActionRow>
              {adding ? (
                <div className="lab-add">
                  <TextField label={LAB_COPY.whyNote} value={note} maxLength={300} autoFocus onChange={setNote} />
                  <ActionRow>
                    <Button small onClick={() => setAdding(null)}>{LAB_COPY.close}</Button>
                    <Button small variant="primary" busy={action.pending} disabled={!note.trim()} onClick={() => void addCase()}>
                      {LAB_COPY.add}
                    </Button>
                  </ActionRow>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
